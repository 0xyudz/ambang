/**
 * The `ambang` command: a dispatcher, so `npx ambang verify <receipt>` is real.
 *
 * ## Why this file exists rather than pointing `bin` at `scripts/verify.mjs`
 *
 * The site and the README promise a verify command. A promise in the product
 * surface that no binary fulfils is the one broken thing a page about verifiability
 * cannot have, so the command has to exist as a command — with a `bin` entry, a
 * subcommand it recognises, and a usage message when it is called with something
 * else.
 *
 * The verifier itself stays in `scripts/verify.mjs`, which remains runnable
 * directly. This file only decides which script a subcommand maps to, so there is
 * exactly one implementation of verification and two ways to reach it.
 *
 * ## Why the subcommand is checked rather than ignored
 *
 * A misspelled subcommand must not silently run the verifier on nothing, and a bare
 * invocation must not exit 0 having done nothing — a judge scripting
 * `ambang verify x.json && …` would read that as a pass. An unknown subcommand
 * exits 2, the same code the verifier uses for malformed input, so a script cannot
 * confuse "I was called wrong" with "the receipt did not match".
 */
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VERIFY = join(ROOT, "scripts", "verify.mjs");

/** Same code the verifier uses for input it cannot act on. */
const EXIT_USAGE = 2;

const USAGE = [
  "ambang — LP range planner for Solana pools",
  "",
  "Usage:",
  "  ambang verify <receipt-file>    Re-derive a receipt from the committed snapshot",
  "                 [--signature <tx>] [--rpc <url>]",
  "",
  "The recomputation is offline: it reads data/snapshots/ and dist/engine.mjs from this",
  "checkout, needs no API key, and makes no network calls. Adding --signature reads the",
  "receipt's memo back over JSON-RPC and checks it against the receipt.",
  "",
  "Exit codes: 0 match, 1 mismatch, 2 malformed input, 3 cannot decide (RPC unreachable",
  "or the signature is unknown).",
].join("\n");

const [command, ...rest] = process.argv.slice(2);

if (command === "verify") {
  // Forward every remaining argument untouched, so the verifier keeps owning its
  // own usage message and its own exit codes.
  const result = spawnSync(process.execPath, [VERIFY, ...rest], { stdio: "inherit" });
  process.exit(result.status ?? EXIT_USAGE);
}

console.error(command === undefined ? USAGE : `ambang: unknown command "${command}"\n\n${USAGE}`);
process.exit(EXIT_USAGE);
