/**
 * Offline verification of a receipt, for a judge with no key and no network.
 *
 * This file is deliberately dependency-free and imports nothing from `core/`:
 * it cannot read TypeScript, and falling back to `tsx` would add a dependency a
 * judge may not have. Instead it imports `dist/engine.mjs`, built by
 * `npm run build:engine`, and refuses to run if that artifact is missing. A
 * verifier that silently substitutes something else is not a verifier.
 *
 * The check is the whole trust argument: read the snapshot the receipt names, hash
 * it, re-run the engine with the receipt's params, rebuild the receipt, and compare
 * the two hashes. If they match, the number on the site is the number the engine
 * produces from data anyone can re-download.
 *
 * Exit codes: 0 match, 1 mismatch, 2 malformed or unverifiable input.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE_PATH = join(ROOT, "dist", "engine.mjs");
const CONFIG_PATH = join(ROOT, "config", "config.json");
const DATA_DIR = join(ROOT, "data");

const EXIT_MATCH = 0;
const EXIT_MISMATCH = 1;
const EXIT_MALFORMED = 2;

main().catch((error) => {
  console.error(`verify: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(EXIT_MALFORMED);
});

async function main() {
  const receipt = readReceipt(process.argv[2]);
  const engine = await loadEngine();
  const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));

  const snapshot = readSnapshotFile(receipt);
  const actualSnapshotHash = hashSnapshot(engine, snapshot);
  const snapshotOk = snapshot.canonicalHash === actualSnapshotHash;
  const output = engine.simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params: receipt.params,
    config,
    now: receipt.createdAt,
    resultId: receipt.resultId,
  });
  const computedHash = engine.buildReceipt({
    resultId: receipt.resultId,
    engineVersion: receipt.engineVersion,
    snapshotHash: actualSnapshotHash,
    pool: receipt.pool,
    date: receipt.date,
    params: receipt.params,
    result: output,
    createdAt: receipt.createdAt,
    hasher: engine.sha256,
  }).resultHash;

  const findings = compare({ receipt, config, actualSnapshotHash, snapshotOk, computedHash });
  report({ receipt, config, actualSnapshotHash, computedHash, findings });
  process.exit(findings.length === 0 ? EXIT_MATCH : EXIT_MISMATCH);
}

/** Accepts a path to a receipt JSON file, or the JSON itself as one argument. */
function readReceipt(argument) {
  if (typeof argument !== "string" || argument.trim() === "") {
    throw new Error("usage: node scripts/verify.mjs <receipt-file-or-json>");
  }

  const text = existsSync(resolve(argument))
    ? readFileSync(resolve(argument), "utf8")
    : argument;

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `input is neither an existing file nor valid JSON (${error instanceof Error ? error.message : String(error)}).`,
    );
  }

  const problems = describeReceiptProblems(parsed);
  if (problems.length > 0) {
    throw new Error(`malformed receipt: ${problems.join("; ")}.`);
  }

  return parsed;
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

/** Returns one sentence per reason the receipt does not verify. Empty means match. */
function compare({ receipt, config, actualSnapshotHash, snapshotOk, computedHash }) {
  const findings = [];

  if (!snapshotOk) {
    findings.push(
      `snapshot ${receipt.pool}/${receipt.date} does not match its stored canonicalHash.`,
    );
  }
  if (receipt.snapshotHash !== actualSnapshotHash) {
    findings.push(
      `receipt.snapshotHash names a different snapshot (receipt ${receipt.snapshotHash}, actual ${actualSnapshotHash}).`,
    );
  }
  if (receipt.engineVersion !== config.version) {
    findings.push(
      `receipt.engineVersion ${receipt.engineVersion} differs from this verifier's ${config.version}.`,
    );
  }
  if (computedHash !== receipt.resultHash) {
    findings.push(
      "resultHash differs: the engine output, the params, or the snapshot changed since the receipt was written.",
    );
  }

  return findings;
}

function report({ receipt, config, actualSnapshotHash, computedHash, findings }) {
  console.log("Ambang verifier — offline, no key, no network");
  console.log(`receipt          ${receipt.resultId} (${receipt.pool}/${receipt.date})`);
  console.log(`engine        ${receipt.engineVersion} (verifier ${config.version})`);
  console.log(`snapshotHash  stored   ${receipt.snapshotHash}`);
  console.log(`              computed ${actualSnapshotHash}`);
  console.log(`resultHash    stored   ${receipt.resultHash}`);
  console.log(`              computed ${computedHash}`);
  console.log(findings.length === 0 ? "MATCH" : "MISMATCH");

  for (const finding of findings) {
    console.log(`  - ${finding}`);
  }
}

/** Shape checks, as data, so a missing field is reported by name. */
function describeReceiptProblems(parsed) {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return ["the receipt is not a JSON object"];
  }

  const checks = [
    ["resultId must be a string", typeof parsed.resultId === "string"],
    ["engineVersion must be a string", typeof parsed.engineVersion === "string"],
    ["snapshotHash must be a string", typeof parsed.snapshotHash === "string"],
    ["pool must be a string", typeof parsed.pool === "string"],
    ["date must be YYYY-MM-DD", /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)],
    ["params must be an object", isRecord(parsed.params)],
    ["resultHash must be a string", typeof parsed.resultHash === "string"],
    ["createdAt must be a string", typeof parsed.createdAt === "string"],
  ];

  return checks.filter(([, holds]) => !holds).map(([name]) => name);
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
