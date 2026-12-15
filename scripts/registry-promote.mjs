/**
 * Promotes committed captures into `data/registry/` + `data/evidence/`, or refuses.
 *
 * Run with `npm run registry:promote`. Read-only over the capture directory (default
 * `data/capture-gen2/`, overridable with `--dir`); it writes only the two runtime
 * directories, and it refuses to overwrite a registry it did not build in this run unless
 * `--force` is passed by a human.
 *
 * ## Why a script and not a hand-written registry
 *
 * `data/registry/registry.json` is the file R01 reads. Writing it by hand from the captures
 * would make it a transcription of the thing it exists to be checked against: the digest in
 * the registry would be typed from the digest in the record, and a typo would be
 * indistinguishable from a forgery. So every value in the emitted registry comes from a
 * function that read it out of a file and compared it to an independent declaration.
 *
 * ## What makes a capture promotable
 *
 * `core/registry/promotion-observation.ts` is the whole of it, and it is pure so it can be
 * tested against literals. This script only supplies the bytes, the declarations, and the
 * two output paths.
 *
 * ## Why the declared families are in this file and not in the captures
 *
 * A capture records bytes: owner program, space, discriminator. It does not record that
 * `CAMMCzo5…` is a concentrated-liquidity venue. That is external knowledge, so it is
 * written down here as a declaration with its own provenance, and the build refuses a pool
 * whose program has no declaration. The alternative — inferring `clmm` from the snapshot's
 * `dex` label — is the forbidden inference: a snapshot's `dex` is a venue *name* and R24/R25
 * ask about a *mechanism*.
 *
 * ## Why this does not touch `maxEvidenceAgeDays`
 *
 * It is emitted empty and R36 refuses every pool until an operator supplies the number.
 * Phase 3.12 §5.6 ratifies the mechanism and deliberately declines to ratify the value, so a
 * script that filled it in would be choosing a policy. `--max-evidence-age-days` exists so
 * the number can be supplied explicitly by someone entitled to choose it; without it, the
 * emitted registry authorises nothing, which is the honest default.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { sha256 } from "../adapters/storage/sha256.ts";
import { deriveProgramAddress } from "../adapters/solana/program-address.ts";
import { GENESIS_HASHES } from "../adapters/solana/rpc-target.ts";
import { writeJsonFile } from "../adapters/storage/evidence-writer.ts";
import { readPromotion } from "../core/registry/promotion-observation.ts";
import { buildRegistry } from "../core/registry/promotion-registry.ts";
import { signEd25519, verifyEd25519, publicKeyOf } from "../adapters/crypto/ed25519.ts";
import { digestWith } from "../core/hash/digest.ts";
import { manifestDigest } from "../core/registry/trust-anchor.ts";
import { promotionGate, manifestForPromotion } from "./lib/promotion-gate.mjs";
import { ENV_MANIFEST, ENV_SIGNING_KEY, readAnchor } from "./lib/promotion-anchor.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CAPTURE_DIR = path.join(ROOT, "data", "capture-gen2");
const REGISTRY_DIR = path.join(ROOT, "data", "registry");
const EVIDENCE_DIR = path.join(ROOT, "data", "evidence");
const EXPECTATIONS = path.join(ROOT, "config", "registry-expectations.json");

/**
 * What each program *is*, declared rather than inferred.
 *
 * `family` comes from `config/config.json`'s `poolTypeByDex` — the repository's own mapping
 * from a DEX label to a pool type — combined with the owner program measured on chain. The
 * provenance line is the chain: `raydium-clmm` and `pancakeswap-v3-solana` and `orca` are in
 * `poolTypeByDex.clmm`, and each owns exactly one program in `registry-expectations.json`.
 *
 * `meteora` appears in `poolTypeByDex.clmm` as `meteora-dlmm-pro`, which is a *different*
 * program from `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` (Meteora DLMM, whose account
 * discriminator is `LbPair`). So the DLMM program is declared `dlmm`, which is a real
 * mechanism family with no engine model — R41 reports it as `verified-unsupported` rather
 * than refusing it as malformed. Its pools are `unknown` in their snapshots anyway, so R31
 * refuses them first; the declaration is still honest about what the program is.
 */
const DECLARATIONS = [
  {
    programId: "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
    label: "Raydium CLMM",
    family: "clmm",
    modelAvailable: true,
  },
  {
    programId: "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
    label: "Orca Whirlpool",
    family: "clmm",
    modelAvailable: true,
  },
  {
    programId: "HpNfyc2Saw7RKkQd8nEL4khUcuPhQ7WwY1B2qjx8jxFq",
    label: "PancakeSwap v3",
    family: "clmm",
    modelAvailable: true,
  },
  {
    programId: "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
    label: "Meteora DLMM",
    family: "dlmm",
    modelAvailable: false,
  },
];

const NETWORK = "mainnet-beta";
const REGISTRY_VERSION = "1.0.0";

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`registry promotion aborted: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

function main(argv) {
  const captureDir = path.resolve(valueOf(argv, "--dir") ?? CAPTURE_DIR);
  const captures = readCaptures(captureDir);
  const context = {
    artifacts: captures.artifacts,
    expectations: readJson(EXPECTATIONS),
    hasher: sha256,
    deriveProgramAddress,
    genesisHashes: GENESIS_HASHES,
  };

  const readings = captures.records.map((record) => ({
    record,
    reading: readPromotion(record, context),
  }));
  reportReadings(readings);

  const promoted = readings.filter((entry) => entry.reading.ok);
  const refused = readings.filter((entry) => !entry.reading.ok);
  if (refused.length > 0) {
    console.error(`\n${refused.length} capture(s) refused; nothing was written.`);
    return 1;
  }

  return emit(promoted.map((entry) => entry.reading.observation), captureDir, argv);
}

/**
 * Every record in the capture directory, and every artifact beside it.
 *
 * Artifacts are keyed by bare file name, which is what `evidence.artifactPath` holds and
 * what `readArtifact` looks up. A non-file is recorded by its name so the reader refuses it
 * by name rather than reporting a missing file.
 *
 * The directory is a parameter rather than the module constant so a *new* capture set can be
 * promoted without moving files into `data/capture-gen2/` first. Overwriting the gen-2 store
 * to test a gen-3 capture would destroy the evidence the previous registry was built from,
 * and a promotion is supposed to be reproducible from the captures it names.
 */
function readCaptures(captureDir) {
  const names = readdirSync(captureDir).filter((name) => name.endsWith(".json"));
  const artifacts = {};
  const records = [];

  for (const name of names) {
    const full = path.join(captureDir, name);
    if (!statSync(full).isFile()) continue;

    if (name.endsWith(".record.json")) records.push(readJson(full));
    else artifacts[name] = readFileSync(full, "utf8");
  }

  return { artifacts, records };
}

/** One block per capture, so a refusal names the file and every reason it failed. */
function reportReadings(readings) {
  console.log("");
  for (const { record, reading } of readings) {
    const label = typeof record?.id === "string" ? record.id : "(unnamed record)";
    console.log(`${reading.ok ? "PROMOTE" : "REFUSE "}  ${label}`);
    if (reading.ok) console.log(`  kind=${reading.observation.kind} address=${addressOf(reading.observation)}`);
    else for (const problem of reading.problems) console.log(`  - ${problem}`);
  }
}

function addressOf(observation) {
  return observation.kind === "pool-selector" ? observation.poolAddress : observation.programId;
}

/**
 * Writes the registry and the artifacts it names, or refuses to overwrite.
 *
 * The artifacts are copied rather than referenced: `readRegistrySource` reads
 * `data/evidence/` and a registry that pointed into `data/capture-gen2/` would be naming
 * files that directory listing does not include. Copying is also what makes the promotion a
 * deliberate act — the bytes R01 reads are the bytes this run verified.
 */
function emit(observations, captureDir, argv) {
  const pools = observations.filter((observation) => observation.kind === "pool-selector");
  const programs = observations.filter((observation) => observation.kind === "program-deployment");
  const built = buildRegistry({
    network: NETWORK,
    registryVersion: REGISTRY_VERSION,
    pools,
    programs,
    declarations: DECLARATIONS,
  });

  if (!built.ok) {
    console.error("\nthe registry could not be assembled:");
    for (const problem of built.problems) console.error(`  - ${problem}`);
    return 1;
  }

  const registry = withAgeLimit(built.registry, argv);
  if (registry === null) return 1;

  const authorised = authorise(registry, argv);
  if (!authorised.ok) return 1;

  const written = writeOutputs(registry, observations, captureDir, argv.includes("--force"));
  if (!written.ok) {
    console.error(`\n${written.reason}`);
    return 1;
  }

  // The manifest is written last, so a failure to write the registry cannot leave a manifest
  // naming a digest nothing in the tree produces.
  writeManifest(authorised);

  console.log(`\nwrote data/registry/registry.json and ${observations.length} artifact(s) to data/evidence/`);
  console.log("maxEvidenceAgeDays is empty: R36 refuses every pool until an operator supplies a value.");
  return 0;
}

/**
 * The promotion gate: sign the registry, then require that the signature is one the
 * deployment trusts.
 *
 * ## Why the manifest is built here rather than read from disk
 *
 * A promotion is the act that *produces* a manifest. There is nothing to read on the first
 * promotion, and on later ones the previous manifest is what the new one chains to — it is
 * not the authorisation for this registry. So the operator signs the registry they are about
 * to publish, and the gate then checks that signature against the deployment's anchor.
 *
 * ## Why that check is not circular
 *
 * The obvious objection is "you signed it, of course it verifies". It verifies against
 * `AMBANG_TRUSTED_REGISTRY_KEYS`, which is **not** the key that signed — it is the list the
 * *deployment* provisions. An attacker who runs this script with their own signing key
 * produces a manifest whose `keyId` is not in that list, and the gate refuses with
 * `key-untrusted`. So the check answers the question that matters: does the key that signed
 * this registry appear in the set the runtime will trust? If not, publishing it would only
 * produce a registry that R49 refuses at every run.
 *
 * ## Why this runs before anything is written
 *
 * The whole point is that an unauthorised registry never reaches `data/registry/`. Checking
 * after the write would leave the forged bytes in the tree for the duration of the failure,
 * and a script that crashed between the write and the check would leave them permanently. So
 * the order is: build the registry in memory, authorise it, and only then touch the disk.
 */
function authorise(registry, argv) {
  const anchor = readAnchor(process.env);
  if (!anchor.ok) {
    console.error(`\n${anchor.reason}`);
    return { ok: false };
  }

  const missing = anchorGaps(anchor);
  if (missing !== null) {
    console.error(`\npromotion refused: ${missing}`);
    return { ok: false };
  }

  const signed = signRegistry(registry, anchor, argv);
  if (!signed.ok) return signed;

  const verdict = promotionGate({
    registry,
    manifest: signed.manifest,
    trustedKeys: anchor.keys,
    verifySignature: verifyEd25519,
    hasher: sha256,
    previousManifest: publishedManifest(anchor.manifestPath),
  });
  if (!verdict.ok) {
    console.error("\npromotion refused: the registry is not authorised.");
    for (const problem of verdict.problems) console.error(`  - ${problem}`);
    return { ok: false };
  }

  return { ok: true, manifest: signed.manifest, manifestPath: anchor.manifestPath };
}

/** The first thing the deployment has not provisioned, as a sentence, or `null`. */
function anchorGaps(anchor) {
  if (anchor.keys.length === 0) {
    return (
      "no trusted registry key is provisioned, so a signature could not be checked. " +
      "Set AMBANG_TRUSTED_REGISTRY_KEYS to the operator's public key before promoting."
    );
  }
  if (anchor.signingKeyHex === null) {
    return `${ENV_SIGNING_KEY} is not set, so nothing can sign the manifest. A registry nobody signed is exactly what R49 refuses.`;
  }
  if (anchor.manifestPath === null) {
    return `${ENV_MANIFEST} is not set, so the manifest has nowhere to go.`;
  }

  return null;
}

/** The manifest signed over `registry`, chained to whatever is published. */
function signRegistry(registry, anchor, argv) {
  let registryDigest;
  try {
    registryDigest = digestWith(sha256, registry);
  } catch (error) {
    console.error(`\npromotion refused: the registry cannot be canonicalised (${error instanceof Error ? error.message : String(error)}).`);
    return { ok: false };
  }

  const previous = publishedManifest(anchor.manifestPath);
  const built = manifestForPromotion({
    registryDigest,
    registryVersion: REGISTRY_VERSION,
    signedAt: signedAtOf(argv),
    previousManifestDigest: previous === null ? null : manifestDigest(sha256, previous.manifest),
    keyId: keyIdFor(anchor),
  });

  return { ok: true, manifest: { ...built.payload, signature: signEd25519(built.message, anchor.signingKeyHex) } };
}

/**
 * The key id the manifest will name.
 *
 * The operator's signing key must correspond to one of the provisioned keys, and the only way
 * to know which is to compare public halves. Deriving the public key from the seed and looking
 * it up means the manifest names a key the anchor really holds — so a mismatched seed produces
 * a `key-untrusted` refusal rather than a manifest that names a key it cannot verify against.
 */
function keyIdFor(anchor) {
  const publicKeyHex = publicKeyOf(anchor.signingKeyHex);
  const match = anchor.keys.find((key) => key.publicKeyHex === publicKeyHex);

  return match === undefined ? "unprovisioned-signing-key" : match.keyId;
}

/** Writes the authorised manifest, after the registry and evidence are on disk. */
function writeManifest(authorised) {
  writeJsonFile({
    dir: path.dirname(authorised.manifestPath),
    name: path.basename(authorised.manifestPath),
    value: authorised.manifest,
    force: true,
  });
  console.log(`\nwrote the signed manifest to ${path.basename(authorised.manifestPath)}.`);
}

/** The published manifest, or `null` when there is none to read. */
function publishedManifest(manifestPath) {
  if (manifestPath === null) return null;

  try {
    return { manifest: readJson(manifestPath), hasher: sha256 };
  } catch {
    return null;
  }
}

/**
 * The instant to record as `signedAt`.
 *
 * `--signed-at` exists so a test can produce a deterministic manifest; without it the clock
 * is read, which is correct for a human promoting a registry and wrong for a fixture.
 */
function signedAtOf(argv) {
  const raw = valueOf(argv, "--signed-at");
  if (raw !== null) return raw;

  return new Date().toISOString();
}

/**
 * The registry with an operator-supplied age limit, or `null` when the value is unusable.
 *
 * The number is never defaulted. A missing flag leaves the section empty, which is a registry
 * that authorises nothing; a present flag must be a positive integer, because R36's own
 * predicate (`isPositiveInteger`) accepts nothing else and a value it would refuse is a
 * misconfiguration worth reporting here rather than at the first run.
 */
function withAgeLimit(registry, argv) {
  const raw = valueOf(argv, "--max-evidence-age-days");
  if (raw === null) return registry;

  const days = Number(raw);
  if (!Number.isInteger(days) || days <= 0) {
    console.error(`--max-evidence-age-days must be a positive integer, got ${JSON.stringify(raw)}.`);
    return null;
  }

  return { ...registry, maxEvidenceAgeDays: { "pool-selector": days } };
}

/**
 * Writes every artifact first, then the registry that names them.
 *
 * The order matters and is not cosmetic: a registry written first would name artifacts that a
 * later failure never produced, so R01 would accept a document whose evidence is missing. The
 * reverse order leaves at worst an unreferenced artifact, which no loader reads because the
 * browser fetches only the paths the registry names.
 */
function writeOutputs(registry, observations, captureDir, force) {
  const artifacts = writeArtifacts(observations, captureDir, force);
  if (!artifacts.ok) return artifacts;

  const registryWrite = writeJsonFile({
    dir: REGISTRY_DIR,
    name: "registry.json",
    value: registry,
    force,
  });
  if (registryWrite.ok) return { ok: true };

  return {
    ok: false,
    reason:
      registryWrite.reason === "exists"
        ? "data/registry/registry.json already exists; pass --force to replace it deliberately."
        : `could not write the registry (${registryWrite.detail})`,
  };
}

function writeArtifacts(observations, captureDir, force) {
  for (const observation of observations) {
    const text = readFileSync(path.join(captureDir, observation.artifactPath), "utf8");
    const outcome = writeJsonFile({
      dir: EVIDENCE_DIR,
      name: observation.artifactPath,
      value: JSON.parse(text),
      force,
    });
    if (outcome.ok) continue;

    return {
      ok: false,
      reason:
        outcome.reason === "exists"
          ? `data/evidence/${observation.artifactPath} already exists; pass --force to replace it deliberately.`
          : `could not write ${observation.artifactPath} (${outcome.detail})`,
    };
  }

  return { ok: true };
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function valueOf(argv, flag) {
  const index = argv.indexOf(flag);
  if (index === -1) return null;
  const value = argv[index + 1];

  return typeof value === "string" && !value.startsWith("--") ? value : null;
}
