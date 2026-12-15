/**
 * Generates a registry signing keypair and the exact anchor value a deployment provisions.
 *
 * ## Why this exists
 *
 * Every refusal in the trust chain ends with the same instruction: provision
 * `AMBANG_TRUSTED_REGISTRY_KEYS` and `AMBANG_REGISTRY_SIGNING_KEY`. Nothing in the repository
 * produced either value. An operator reading those refusals had to hand-roll an ed25519 key with
 * some other tool, encode the seed as 32 bytes of lowercase hex, derive the public half, and spell
 * the anchor as a JSON array — four steps with a silent failure mode each, and the last one
 * (`publicKeyHex` must be 64 lowercase hex characters) fails closed in a way that looks like an
 * attack at the gate rather than a typo at provisioning.
 *
 * That is an implementation defect, not an operator requirement. So this script produces both
 * halves in the one encoding the contract accepts, and it is the only thing in the repository that
 * generates key material.
 *
 * ## The three rules this script holds
 *
 * 1. **The private seed goes to a file, never to stdout.** Printing it would put it in a terminal
 *    scrollback, a shell history, a CI log, and any transcript of the session. `--out` writes it
 *    with owner-only permissions where the platform supports it, and the path is the only thing
 *    echoed back. `--print-seed` exists for an operator who has decided they want it on stdout,
 *    and it says what that costs before it does it.
 *
 * 2. **The anchor value is safe to print.** It carries only `keyId` and `publicKeyHex` — the
 *    public half. That is the value that goes into the deployment's environment.
 *
 * 3. **It refuses to overwrite key material.** A second run that clobbered a seed would destroy
 *    the only copy of the key that signs the registry, and every manifest ever signed with it
 *    would become unverifiable-by-rotation rather than merely old. `--force` is required, and the
 *    refusal explains what would be lost.
 *
 * ## What this script deliberately does not do
 *
 * It does not deliver the anchor to the deployment. The whole point of a trust anchor is that it
 * arrives through a channel separate from the tree it protects; a script in the tree that also
 * provisioned the runtime would collapse that separation. It prints the value and stops. The
 * delivery is `OPERATOR_REQUIRED` and is documented in `docs/TRUST_ANCHOR_PROVISIONING.md`.
 *
 * ## Why the seed file is not in `data/`
 *
 * `data/` is served as static files by the built app (`vite.config.ts` copies it to `dist/data/`).
 * A seed written there would be published. The default path is outside the repository entirely,
 * and the script refuses a path inside it unless `--force` is given, because the failure is silent
 * and total: the key would be readable at a URL.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { publicKeyOf } from "../adapters/crypto/ed25519.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The seed length ed25519 takes, in bytes. */
const SEED_BYTES = 32;

/** The anchor format both the runtime and the promotion gate parse. */
const KEY_ID_PATTERN = /^[A-Za-z0-9._:-]+$/;

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`key generation aborted: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    usage();
    return 0;
  }

  const keyId = valueOf(argv, "--key-id");
  if (keyId === null || !KEY_ID_PATTERN.test(keyId)) {
    console.error(
      "--key-id is required and must be a stable, human-readable identifier " +
        '(letters, digits, ".", "_", ":", "-"), e.g. --key-id ops-2026-01.',
    );
    return 2;
  }

  const out = path.resolve(valueOf(argv, "--out") ?? defaultSeedPath(keyId));
  const guard = seedPathProblem(out, argv.includes("--force"));
  if (guard !== null) {
    console.error(guard);
    return 2;
  }

  // 32 bytes from the platform CSPRNG. Not a passphrase, not a hash of one: an ed25519 seed must
  // have full entropy, and a memorable string never does.
  const seedHex = randomBytes(SEED_BYTES).toString("hex");
  const publicKeyHex = publicKeyOf(seedHex);

  writeSeed(out, seedHex);
  report({ keyId, publicKeyHex, out, printSeed: argv.includes("--print-seed") , seedHex });

  return 0;
}

/**
 * Why this seed path is unsafe, or `null` when it is fine.
 *
 * Two refusals, both about a silent and total failure rather than a tidy one: writing inside the
 * repository can put the seed in `dist/data/` (served to the world) or in a commit, and overwriting
 * an existing seed destroys the only copy of the key.
 */
function seedPathProblem(out, force) {
  if (insideRepo(out) && !force) {
    return (
      `refusing to write key material inside the repository (${path.relative(ROOT, out)}). ` +
        "data/ is served as static files by the built app, and a committed seed is a published key. " +
        "Choose a path outside the repository, or pass --force if you have a specific reason."
    );
  }

  if (existsSync(out) && !force) {
    return (
      `${out} already exists. Overwriting it would destroy the only copy of the key that signs the ` +
        "registry, and every manifest signed with it becomes unverifiable. Pass --force to overwrite " +
        "deliberately, or choose a new --out."
    );
  }

  return null;
}

/** Whether an absolute path resolves inside the repository root. */
function insideRepo(out) {
  const relative = path.relative(ROOT, out);

  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Writes the seed with owner-only permissions where the platform honours them. */
function writeSeed(out, seedHex) {
  mkdirSync(path.dirname(out), { recursive: true });
  // `mode` is honoured on POSIX; Windows ignores it, which is why the path rule above matters more
  // than the mode. The file is one line of hex and a trailing newline.
  writeFileSync(out, `${seedHex}\n`, { encoding: "utf8", mode: 0o600 });
}

/** The default seed location: outside the repository, in the operator's own directory. */
function defaultSeedPath(keyId) {
  const home = process.env.USERPROFILE ?? process.env.HOME ?? ROOT;
  return path.join(home, ".ambang", `registry-signing-key-${keyId}.hex`);
}

/**
 * Prints the anchor value and what to do with each half.
 *
 * The seed is *not* printed by default. When `--print-seed` is passed it is printed last, after the
 * warning, so a terminal that scrolls still shows the warning above it.
 */
function report({ keyId, publicKeyHex, out, printSeed, seedHex }) {
  const anchor = JSON.stringify([{ keyId, publicKeyHex }]);

  console.log("");
  console.log("registry signing key generated.");
  console.log("");
  console.log(`  key id      ${keyId}`);
  console.log(`  public key  ${publicKeyHex}`);
  console.log(`  seed file   ${out}   (owner-only; never commit or serve this)`);
  console.log("");
  console.log("1. Provision the anchor in the deployment's environment (public half only):");
  console.log("");
  console.log(`     AMBANG_TRUSTED_REGISTRY_KEYS=${anchor}`);
  console.log("");
  console.log("2. Provision the seed in the environment that runs `npm run registry:promote`");
  console.log("   (the signing host, not the serving host, if they differ):");
  console.log("");
  console.log("     AMBANG_REGISTRY_SIGNING_KEY=<contents of the seed file>");
  console.log("");
  console.log("3. Publish the manifest outside data/registry/, then point the runtime at it:");
  console.log("");
  console.log("     AMBANG_REGISTRY_MANIFEST_PATH=/abs/path/outside/the/repo/registry-manifest.json");
  console.log("");
  console.log("The seed never leaves this machine through this script. Delivering the anchor to the");
  console.log("deployment is a separate, out-of-band action — see docs/TRUST_ANCHOR_PROVISIONING.md.");
  console.log("");

  if (printSeed) {
    console.log("!! --print-seed was requested. This seed is now in your terminal scrollback, your");
    console.log("!! shell history if you redirect it, and any log that captures this session. Rotate");
    console.log("!! the key after use if any of those are shared.");
    console.log("");
    console.log(seedHex);
  }
}

function usage() {
  console.log(
    [
      "usage: npm run registry:keygen -- --key-id <id> [--out <path>] [--force] [--print-seed]",
      "",
      "  --key-id      required; a stable identifier the manifest and anchor both name",
      "  --out         where to write the 32-byte seed (default: ~/.ambang/registry-signing-key-<id>.hex)",
      "  --force       allow a path inside the repository, or overwriting an existing seed",
      "  --print-seed  also print the seed to stdout (it lands in scrollback and logs)",
    ].join("\n"),
  );
}

/** `--flag value` from an argv slice, or `null`. */
function valueOf(argv, flag) {
  const index = argv.indexOf(flag);
  if (index === -1) return null;

  const value = argv[index + 1];
  return value === undefined || value.startsWith("--") ? null : value;
}
