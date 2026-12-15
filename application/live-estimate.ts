/**
 * One live estimate: the engine over a live CoinGecko record, with no receipt.
 *
 * ## Why this exists beside `run-simulation.ts`
 *
 * A receipted run answers "is this position authorized, and can a judge recompute it?"
 * A live estimate answers a narrower question: "what would this position have done over
 * the live series this screen just read?" The second question has no committed snapshot
 * to hash and no registry entry to classify, so it must never mint a receipt or borrow
 * one. The return type makes that structural: it carries an output and the instant the
 * record was read, and no receipt field exists to fill in.
 *
 * ## Why the engine is allowed to run here
 *
 * `scripts/lib/no-bypass-rules.mjs` names this file in `UNGATED_ALLOWLIST`. The gate it
 * skips is the authorization gate, and skipping it is the point: there is no
 * authorization to check. What is checked instead is the record itself — live origin,
 * at least one provenance entry, a present candle series, and a window that fits the
 * series. A record that fails any of those produces a sentence, not a number.
 *
 * ## Why the fallback model is named in the output, not hidden
 *
 * A live record carries no mechanism classification, so the pool is handed to the
 * engine as `unknown` and the engine selects the constant-product curve. That choice
 * can understate IL on a concentrated pool, which is why `ModelChoice` carries
 * `isConservative` and the screen prints it. This module does not pretend to know the
 * curve; it makes the guess visible.
 */
import { simulate } from "../core/engine/simulate.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { MarketPoolRecord } from "../core/types/market-data.js";
import type { PoolMeta } from "../core/types/pool-meta.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";

export type LiveEstimateOutcome =
  | {
      readonly ok: true;
      readonly output: SimulateOutput;
      /** When the record was read, or `null` when the bridge recorded no instant. */
      readonly retrievedAt: string | null;
    }
  | { readonly ok: false; readonly reason: string };

export type LiveEstimateInput = {
  readonly record: MarketPoolRecord;
  readonly params: SimParams;
  readonly config: AmbangConfig;
  /** ISO8601 instant, injected so the engine never reads a clock. */
  readonly now: string;
};

export function liveEstimate(input: LiveEstimateInput): LiveEstimateOutcome {
  const { record, params } = input;
  const refusal = refusalOf(record, params);
  if (refusal !== null) return no(refusal);

  try {
    const output = simulate({
      pool: poolOf(record),
      candles: record.ohlcv.present ? record.ohlcv.value : [],
      params,
      config: input.config,
      now: input.now,
      resultId: "live-estimate",
    });

    return {
      ok: true,
      output,
      retrievedAt: record.provenance[0]?.retrievedAt ?? null,
    };
  } catch (error) {
    return no(error instanceof Error ? error.message : "The engine refused this live series.");
  }
}

/**
 * The record and window checks, or `null` when the estimate may run.
 *
 * Split from `liveEstimate` so the branching is a named question ("what is wrong with this
 * input?") rather than a preamble inside a try block. Every refusal here is a sentence for the
 * screen: a record that fails one of these has no estimate, and saying why is the result.
 */
function refusalOf(record: MarketPoolRecord, params: SimParams): string | null {
  if (record.origin !== "live" && record.origin !== "cached-live") {
    return (
      "This is not a live market reading, so the live estimate path does not apply. " +
      "Open a committed pool to run a receipted simulation."
    );
  }
  if (record.provenance.length === 0) {
    return "The live reading carries no provenance record, so there is no read to name.";
  }

  const candles = record.ohlcv.present ? record.ohlcv.value : null;
  if (candles === null || candles.length === 0) {
    return "The live response carried no candle series, so there is no window to replay.";
  }
  if (params.lookbackDays > candles.length) {
    return (
      `The live series holds ${String(candles.length)} candles, but the requested window ` +
      `needs ${String(params.lookbackDays)}. Choose a window no longer than the series.`
    );
  }

  return null;
}

/** The live record as the pool the engine needs. No measured fee is claimed here. */
function poolOf(record: MarketPoolRecord): PoolMeta {
  return {
    address: record.poolAddress,
    name: record.name.present ? record.name.value : "This pool",
    dex: record.dex.present ? record.dex.value : null,
    // The API publishes no mechanism classification for a live pool. `unknown` makes
    // the engine fall back to the labelled constant-product model rather than guessing.
    type: "unknown",
    reserveInUsd: record.liquidityUsd.present ? record.liquidityUsd.value : "",
    poolCreatedAt: record.poolCreatedAt.present ? record.poolCreatedAt.value : null,
    // The fee is a form input on this path; the pool record does not measure one.
    feeTier: null,
  };
}

function no(reason: string): LiveEstimateOutcome {
  return { ok: false, reason };
}
