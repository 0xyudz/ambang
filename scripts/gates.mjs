/**
 * Phase 0 gates: five questions about the Coingecko API, measured live.
 *
 * Run with `npm run gates`. This is a diagnostic, not product code — it is the
 * script that decides whether the product can be built at all, and its output is
 * committed as `docs/gates.json` so the verdicts can be re-checked without a key.
 *
 * ## Why this file exists
 *
 * The five verdicts in `docs/gates.md` were measured by hand on 2026-12-02, and
 * the brief requires a reproducible script "because you must be able to re-run it
 * after any API change". This is that script. It is deliberately *not* the
 * product's snapshot path: a gate failing must never write a partial snapshot, so
 * nothing here imports the snapshot writer.
 *
 * ## What it refuses to do
 *
 * It does not turn an unmeasurable gate into a pass, a fail, or a zero. A request
 * that fails is reported as **unmeasurable** with the HTTP status and the response
 * body, and the run exits 2 — distinct from 1, which means "measured, and the
 * answer was no". A gate nobody could measure is not evidence either way, and the
 * whole point of Phase 0 was to find out which of those two things happened.
 *
 * It also does not weaken a criterion to make a gate pass. G2 and G3 failed, and
 * both failures narrowed the product honestly. The thresholds live in
 * `lib/gate-verdicts.mjs` and are asserted by tests at their boundaries.
 *
 * ## Cost
 *
 * Under 60 calls. The limiter in `adapters/coingecko/rate-limit.ts` enforces both
 * the 5-per-second pacing and a hard per-run ceiling, so a bug in a paging loop
 * cannot spend the monthly budget.
 */
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "../adapters/coingecko/client.ts";
import { createRateLimiter, QuotaExceededError } from "../adapters/coingecko/rate-limit.ts";
import { renderSummary, renderTable } from "./lib/gate-report.mjs";
import { probeG1, probeG2, probeG3, probeG4, probeG5 } from "./lib/gate-probes.mjs";
import { summarise } from "./lib/gate-verdicts.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV_PATH = path.join(ROOT, ".env");
const OUTPUT_PATH = path.join(ROOT, "docs", "gates.json");
const BASE_URL = "https://pro-api.coingecko.com/api/v3/";

/** The tokenized-stock issuer the brief names. Overridable for a re-run. */
const DEFAULT_ISSUER = "xstocks-ecosystem";
const FEE_SAMPLE_SIZE = 10;
const MAX_CALLS = 60;
const REQUESTS_PER_SECOND = 5;
/** Deep enough that a pool created before mid-2025 is measured to its floor. */
const DEPTH_TARGET_DAYS = 730;

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * The key, or a clear error. Loaded from `.env` when the process environment does
 * not already carry it, because a `npm run` on Windows does not inherit the file.
 */
function readApiKey() {
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);

  const key = process.env.COINGECKO_API_KEY;
  if (typeof key !== "string" || key === "") {
    throw new Error(
      `COINGECKO_API_KEY is not set. Add it to ${ENV_PATH} (see .env.example). ` +
        "The key is sent in a header, never in the URL.",
    );
  }
  return key;
}

/**
 * Whether this invocation was meant to spend API budget.
 *
 * ## Why a dry run is the default
 *
 * A `.env` with a key in it means every accidental `npm run gates` costs real
 * quota — around 55 calls, which is small against 500,000 but not nothing, and
 * the mistake is invisible until the monthly report arrives. Worse, a diagnostic
 * that runs on import cannot be exercised in CI or in a test without a key and a
 * network.
 *
 * So the run must be asked for: `npm run gates -- --run`. Without it the script
 * prints what it *would* do and exits 0, which is the honest shape for something
 * whose only side effect is spending money.
 */
function shouldRun() {
  return process.argv.includes("--run");
}

/**
 * Prints the plan when no run was requested, including what it costs.
 *
 * The call estimate is deliberately approximate and labelled as such. A precise
 * number would need to know how many pools each probe picks before any request is
 * made, and a promise of "exactly 55" that turns into 61 on a different day is
 * worse than an honest "about 55".
 */
function printDryRun() {
  console.log("gates: dry run, nothing was requested.");
  console.log("");
  console.log("  G1  pool list, daily OHLCV, pool detail        ~3 calls");
  console.log("  G2  two pool list pages, ten pool details      ~12 calls");
  console.log("  G3  two list pages, four pools paged backwards  ~10 calls");
  console.log("  G4  issuer list, issuer, 17 mint batches        ~20 calls");
  console.log("  G5  one trades page                            ~1 call");
  console.log("");
  console.log(`  about ${MAX_CALLS} calls at most, paced at ${REQUESTS_PER_SECOND}/second`);
  console.log("");
  console.log("Run it with:  npm run gates -- --run");
  console.log(`Evidence is written to docs/gates.json; nothing is written in a dry run.`);
}

/**
 * Records one probe's outcome.
 *
 * The three shapes are kept distinct on purpose. `unmeasurable` is not a verdict,
 * so it is not pushed into the verdict list and it forces exit 2 — a run that
 * could not answer the question has not answered it.
 */
function record(results, id, outcome) {
  if (!outcome.ok) {
    results.unmeasurable.push({ id, reason: outcome.reason });
    console.log(`${id}  UNMEASURABLE  ${outcome.reason}`);
    return;
  }

  results.verdicts.push(outcome.verdict);
  results.readings[id] = outcome.reading;
  const status = outcome.verdict.pass ? "PASS" : "FAIL";
  console.log(`${id}  ${status.padEnd(12)}  ${outcome.verdict.evidence}`);
}

/**
 * Runs all five probes in order.
 *
 * G1 runs first and G5 reuses its pool because the brief makes G1 the gate that
 * decides the product category: if the volume column is not USD, none of the fee
 * work is valid and there is no point spending the rest of the budget. A G1 that
 * could not be measured therefore stops the run rather than continuing into four
 * questions whose answers would not be actionable.
 */
async function runProbes(client, now) {
  const results = { verdicts: [], readings: {}, unmeasurable: [] };

  const g1 = await probeG1(client);
  record(results, "G1", g1);
  if (!g1.ok) {
    console.error("G1 could not be measured, so the remaining gates are not attempted.");
    return results;
  }

  record(results, "G2", await probeG2(client, FEE_SAMPLE_SIZE));

  const oldestWantedTs = Math.floor(now / 1_000) - DEPTH_TARGET_DAYS * 86_400;
  record(results, "G3", await probeG3(client, oldestWantedTs));
  record(results, "G4", await probeG4(client, DEFAULT_ISSUER));
  record(results, "G5", await probeG5(client, g1.reading.pool, now));

  return results;
}

/**
 * Writes the evidence file. `null` is written for anything unmeasured, so a
 * reader can tell "no fee found" from "the request failed".
 */
function writeEvidence(results, calls, now) {
  const payload = {
    generatedAt: new Date(now).toISOString(),
    calls,
    verdicts: results.verdicts,
    unmeasurable: results.unmeasurable,
    readings: results.readings,
  };

  writeFileSync(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`\nevidence: ${path.relative(ROOT, OUTPUT_PATH).split(path.sep).join("/")}`);
}

async function run() {
  if (!shouldRun()) {
    printDryRun();
    return 0;
  }

  const limiter = createRateLimiter({
    requestsPerSecond: REQUESTS_PER_SECOND,
    maxCalls: MAX_CALLS,
    now: () => Date.now(),
    sleep,
  });

  const client = createClient({
    apiKey: readApiKey(),
    baseUrl: BASE_URL,
    limiter,
    fetchImpl: fetch,
    sleep,
  });

  const now = Date.now();
  let results;

  try {
    results = await runProbes(client, now);
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      console.error(`\n${error.message}`);
      return 2;
    }
    throw error;
  }

  console.log("");
  if (results.verdicts.length > 0) console.log(renderTable(results.verdicts));
  console.log("");

  writeEvidence(results, limiter.count(), now);

  if (results.unmeasurable.length > 0) {
    console.error(
      `${results.unmeasurable.length} gate(s) could not be measured: ` +
        `${results.unmeasurable.map((entry) => entry.id).join(", ")}. ` +
        "This is not a verdict. Fix the request and run again.",
    );
    return 2;
  }

  const summary = summarise(results.verdicts);
  console.log(renderSummary(summary, limiter.count()));
  return summary.allPassed ? 0 : 1;
}

try {
  process.exitCode = await run();
} catch (error) {
  console.error(`gate run aborted: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
