import type { Candle } from "./candle.js";
import type { PoolMeta } from "./pool-meta.js";
import type { EngineConfig, SimParams } from "./sim-params.js";
import type { FeeBand } from "../engine/fees/sensitivity-band.js";
import type { ModelChoice } from "../engine/il/select-model.js";
import type { Bounds } from "../engine/range/bounds.js";
import type { HealthResult } from "../engine/score/position-health.js";

/**
 * Everything one simulation needs, and nothing it does not.
 *
 * This is the whole I/O surface of `core/engine/`. If a value is not here, the
 * engine cannot legitimately know it. That is the point: `now` is injected
 * rather than read, `resultId` is passed in rather than generated, and the
 * candle series is handed over rather than fetched. A pure function with a
 * closed input set is one you can re-run years later and get the same answer.
 */
export type SimulateInput = {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: EngineConfig;
  /** ISO8601. Injected so the engine never reads the clock. */
  readonly now: string;
  /** Injected so the engine never generates an ID. */
  readonly resultId: string;
};

/**
 * One day of the simulation, as the chart needs it.
 *
 * `ilPct` and `valueUsd` are measured from the **entry price** to this day's
 * close, not from day to day, so every row answers the same question: "what
 * would this position be worth by now?".
 */
export type DailyRow = {
  /** Candle timestamp, Unix seconds UTC. The only time in the output. */
  readonly t: number;
  readonly close: number;
  readonly fractionInRange: number;
  readonly feeLow: number;
  readonly feeMid: number;
  readonly feeHigh: number;
  readonly cumulativeFeeMid: number;
  /** Negative fraction. `-0.05` means 5% below holding. */
  readonly ilPct: number;
  readonly valueUsd: number;
};

export type Summary = {
  readonly sizeUsd: number;
  /** Always three values. Never a single fee figure. */
  readonly fee: FeeBand;
  readonly ilUsd: number;
  readonly ilPct: number;
  readonly entryCost: number;
  readonly exitCost: number;
  readonly rebalanceCount: number;
  readonly rebalanceCost: number;
  /**
   * Net in USD. When `costsIncluded` is false this excludes every cost term,
   * while the terms above still report what was excluded.
   */
  readonly netUsd: number;
  /** Fraction of `sizeUsd`, never points. */
  readonly netPct: number;
  readonly netVsHodlUsd: number;
  /** `null` when the series is empty: unknown, which is not the same as 0. */
  readonly timeInRange: number | null;
  /** Index of the first day the cumulative fee covered |IL| + entry + exit. */
  readonly breakEvenDay: number | null;
  readonly exitCount: number;
  readonly daysSimulated: number;
  /** The UI must never show `netUsd` without this flag. */
  readonly costsIncluded: boolean;
};

export type SimulateOutput = {
  readonly engineVersion: string;
  /** Close of the last candle: the price now. */
  readonly spot: number;
  /**
   * Close of the first candle: the price the position was entered at.
   *
   * `bounds` is centred on **this**, not on `spot`. The user's question is
   * "given that I enter here, is this range right?", so the range has to be
   * built around the entry. Centring on `spot` would describe a position opened
   * today and then back-tested over a window that starts in the past, and on
   * real data it puts the entry outside its own range — measured on the
   * committed snapshots, two of three pools could not be simulated below a 25%
   * half-width at all.
   */
  readonly entryPrice: number;
  /**
   * `(spot / entryPrice - 1) * 100`. Positive means the price rose over the
   * window. The UI shows it so a range centred on entry is never mistaken for
   * one centred on today's price.
   */
  readonly spotVsEntryPct: number;
  readonly bounds: Bounds;
  readonly model: ModelChoice;
  readonly series: readonly DailyRow[];
  readonly summary: Summary;
  /**
   * The position health score, computed from `summary` and nothing else.
   *
   * The subject is the position, not the token: every input is simulation
   * output, and the label *"Computed by Ambang from simulation output. Not a
   * Coingecko field."* travels with it. `band` is `"incomplete"` whenever a
   * component had no data, so a missing value is never presented as a bad score.
   */
  readonly health: HealthResult;
};
