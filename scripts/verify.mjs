/**
 * Verification of a receipt, offline by default and against the chain on request.
 *
 * This file is deliberately dependency-free: it cannot read TypeScript, and
 * falling back to `tsx` would add a dependency a judge may not have. Instead it
 * imports `dist/engine.mjs`, built by `npm run build:engine`, and refuses to run
 * if that artifact is missing. A verifier that silently substitutes something
 * else is not a verifier.
 *
 * ## The two questions
 *
 * **Recomputation** is the whole trust argument for the number: read the snapshot
 * the receipt names, hash it, re-run the engine with the receipt's params, rebuild
 * the receipt, compare the two hashes. It needs no network and no key, and it is
 * always run.
 *
 * **The chain check** answers a different question — did someone actually publish
 * this hash, and when — and it needs an RPC endpoint. It is opt-in, because
 * `npm run verify -- <receipt>` has to keep working on a judge's machine with the
 * network unplugged. Before this existed the memo was decorative: written to
 * mainnet and never read back by anything that could fail.
 *
 * ## Exit codes
 *
 *     0  match (and, if a chain check was requested, the chain agrees)
 *     1  mismatch: the engine disagrees, or the memo names something else
 *     2  malformed input: the receipt, the snapshot, or the engine bundle is unusable
 *     3  cannot decide: the RPC could not be asked, or has never seen the signature
 *
 * Code 3 exists because 2 used to cover both "your input is broken" and "I could
 * not reach the chain". A script that treats them the same either retries a typo
 * forever or gives up on a transient outage; the distinction is the whole point
 * of separating them.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { readChainMemo } from "./lib/memo-reader.mjs";
import { readLegacyPins } from "./lib/legacy-pins.mjs";
import { compareChain, compareReceipt, renderChain, renderReport } from "./lib/verify-report.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE_PATH = join(ROOT, "dist", "engine.mjs");
const CONFIG_PATH = join(ROOT, "config", "config.json");
const DATA_DIR = join(ROOT, "data");

const EXIT_MATCH = 0;
const EXIT_MISMATCH = 1;
const EXIT_MALFORMED = 2;
const EXIT_UNDECIDED = 3;

main().catch((error) => {
  console.error(`verify: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(EXIT_MALFORMED);
});

async function main() {
  const args = parseArguments(process.argv.slice(2));
  const engine = await loadEngine();
  const receipt = readReceipt(args.input);
  const shape = assertReceiptShape(engine, receipt);
  const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));

  const snapshot = readSnapshotFile(receipt);
  const actualSnapshotHash = hashSnapshot(engine, snapshot);
  const snapshotOk = snapshot.canonicalHash === actualSnapshotHash;
  const rebuilt = recompute(engine, receipt, snapshot, config, actualSnapshotHash);
  const pin = decidePin(engine, receipt);
  const configVerdict = engine.decideConfigVerdict({
    receipt,
    currentDigest: engine.sha256(engine.canonicalize(config)),
  });

  const findings = compareReceipt({
    receipt,
    config,
    actualSnapshotHash,
    snapshotOk,
    rebuilt,
    pin,
    configVerdict,
  });

  const online = args.signature !== null;
  for (const line of renderReport({
    receipt,
    config,
    actualSnapshotHash,
    rebuilt,
    shape: shape.kind,
    findings,
    online,
    pin,
    configVerdict,
  })) {
    console.log(line);
  }

  const chainVerdict = online ? await checkChain(args, receipt, engine, config) : null;
  if (chainVerdict !== null) {
    for (const line of renderChain(chainVerdict.chain, chainVerdict.findings)) console.log(line);
  }

  process.exit(decideExitCode(findings, chainVerdict));
}

/**
 * The exit code, from both halves.
 *
 * A decided mismatch anywhere wins over "cannot decide", because a finding is
 * evidence and an outage is not: a run that could not reach the chain but did
 * find a broken recomputation should still exit 1.
 */
function decideExitCode(findings, chainVerdict) {
  if (findings.length > 0) return EXIT_MISMATCH;
  if (chainVerdict === null) return EXIT_MATCH;
  if (chainVerdict.findings.length > 0) return EXIT_MISMATCH;
  if (chainVerdict.undecided) return EXIT_UNDECIDED;

  return EXIT_MATCH;
}

/**
 * `--signature` and `--rpc`, with the receipt as the only positional argument.
 *
 * The RPC URL falls back to `SOLANA_RPC_URL`, which is what `.env` already holds
 * for `scripts/stamp.mjs` — a reader who stamped a receipt should not have to
 * look the endpoint up again to check it.
 */
function parseArguments(argv) {
  const parsed = { input: undefined, signature: null, rpc: process.env.SOLANA_RPC_URL ?? null };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--signature") {
      parsed.signature = argv[index + 1] ?? null;
      index += 1;
    } else if (value === "--rpc") {
      parsed.rpc = argv[index + 1] ?? null;
      index += 1;
    } else if (parsed.input === undefined) {
      parsed.input = value;
    }
  }

  return parsed;
}

/** Accepts a path to a receipt JSON file, or the JSON itself as one argument. */
function readReceipt(argument) {
  if (typeof argument !== "string" || argument.trim() === "") {
    throw new Error("usage: node scripts/verify.mjs <receipt-file-or-json> [--signature <sig>] [--rpc <url>]");
  }

  const text = existsSync(resolve(argument)) ? readFileSync(resolve(argument), "utf8") : argument;

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `input is neither an existing file nor valid JSON (${error instanceof Error ? error.message : String(error)}).`,
    );
  }

  return parsed;
}

/**
 * The shape verdict, from the engine bundle rather than from a local copy.
 *
 * Phase 3.12 §3.3: `describeReceiptProblems` used to live in this file and check
 * eight fixed fields, which meant this verifier and `verifyResult` each decided what
 * a valid receipt was. The reader is now `readReceiptShape`, shared through
 * `dist/engine.mjs`, so the two cannot disagree.
 *
 * It runs after the engine loads, because that is where the reader comes from. A
 * malformed receipt is still a code-2 exit: the input is unusable, not mismatched.
 */
function assertReceiptShape(engine, receipt) {
  const shape = engine.readReceiptShape(receipt);
  if (shape.kind !== "malformed") return shape;

  throw new Error(`malformed receipt: ${shape.problems.join("; ")}.`);
}

/**
 * P3: is this legacy receipt one that was pinned before v2 existed?
 *
 * The rule itself is `decideLegacyPin`, which comes from the engine bundle so this
 * verifier and `application/verify-result.ts` cannot answer the question differently.
 * This function's only job is to supply the two inputs the rule needs: the receipt and
 * the committed pin file.
 */
function decidePin(engine, receipt) {
  return engine.decideLegacyPin({
    receipt,
    pinFile: readLegacyPins(DATA_DIR),
    hasher: engine.sha256,
  });
}

async function loadEngine() {
  if (!existsSync(ENGINE_PATH)) {
    throw new Error(
      "dist/engine.mjs is missing. Run `npm run build:engine` first; " +
        "verification must use the built engine, never a substitute.",
    );
  }

  return import(pathToFileURL(ENGINE_PATH).href);
}

function readSnapshotFile(receipt) {
  const filePath = join(DATA_DIR, "snapshots", receipt.pool, `${receipt.date}.json`);

  if (!existsSync(filePath)) {
    throw new Error(
      `snapshot not found: ${filePath}. The receipt names data this checkout does not contain.`,
    );
  }

  let snapshot;
  try {
    snapshot = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(
      `snapshot ${filePath} is not valid JSON (${error instanceof Error ? error.message : String(error)}).`,
    );
  }

  if (typeof snapshot !== "object" || snapshot === null || !Array.isArray(snapshot.series?.day)) {
    throw new Error(`snapshot ${filePath} does not have a series.day array.`);
  }

  return snapshot;
}

/** The snapshot hash covers everything except the hash itself. */
function hashSnapshot(engine, snapshot) {
  const payload = { ...snapshot };
  delete payload.canonicalHash;
  return engine.sha256(engine.canonicalize(payload));
}

/**
 * Rebuilds the receipt from the snapshot's **actual** hash, not the claimed one.
 *
 * Keeping the two apart is what lets the report say both "the engine reproduces
 * this result" and "the receipt names the right data": a recomputation seeded
 * with the claimed hash would pass on a receipt pointing at a file it never read.
 */
function recompute(engine, receipt, snapshot, config, actualSnapshotHash) {
  const output = engine.simulate({
    pool: snapshot.pool,
    params: receipt.params,
    candles: snapshot.series.day,
    config,
    now: receipt.createdAt,
    resultId: receipt.resultId,
  });

  return engine.recomputeReceipt({
    receipt: { ...receipt, snapshotHash: actualSnapshotHash },
    result: output,
    hasher: engine.sha256,
  });
}

/**
 * Reads the memo for `--signature` and judges it against the receipt.
 *
 * `undecided` is carried separately from the findings because the two lead to
 * different exit codes and the caller must not merge them.
 */
async function checkChain(args, receipt, engine, config) {
  if (typeof args.rpc !== "string" || args.rpc.trim() === "") {
    return {
      chain: {
        kind: "unreachable",
        reason: "no RPC endpoint: pass --rpc <url> or set SOLANA_RPC_URL.",
      },
      findings: [],
      undecided: true,
    };
  }

  const chain = await readChainMemo({
    rpcUrl: args.rpc,
    signature: args.signature,
    memoPrefix: config.solana.memoPrefix,
    parseMemoText: engine.parseMemoText,
  });

  const undecided = chain.kind === "unreachable" || chain.kind === "no-transaction";

  return { chain, findings: compareChain({ receipt, chain }), undecided };
}
