/**
 * The metric vocabulary: keys, labels, and the shape one observation takes.
 *
 * ## Why every metric carries a unit and a window
 *
 * A figure is only comparable with another figure of the same measurement. `unit` is the
 * dimension (USD, percent, count, candles) and `window` is the period a windowed figure
 * covers (`"24h"`, or a description of the recording span). Carrying both means the
 * comparison can *check* compatibility instead of assuming it, so a fee quoted in percent
 * is never silently compared against one quoted in USD, and a 24h volume is never
 * compared against a lifetime total.
 *
 * ## Why the window is a declaration and not a `string | null`
 *
 * It used to be `string | null`, and that one null carried three unrelated meanings: a
 * figure that has no window at all (a price, a fee rate), a window nobody recorded, and a
 * window nobody had evaluated. The comparison read all three as "these pools disagree
 * about the window" and printed `different windows (unspecified vs unspecified)` — a
 * finding about two pools, produced by a field neither pool had an opinion about.
 *
 * A point observation is not a window that differs from another window; it is a metric the
 * window dimension does not apply to. So the three states are now three, and only
 * `WINDOW_UNSTATED` — a figure that does cover a period the source did not name — is the
 * one that leaves the comparison undecided. `WINDOW_NOT_APPLICABLE` is a domain contract:
 * the dimension is *excluded*, which is a decision this module states rather than a null
 * the comparison has to guess at.
 *
 * ## Why the keys are named once
 *
 * The readers, the comparison and the table all iterate the same list. A key that existed
 * in two of the three would produce a row with no verdict or a verdict with no cell, and
 * the disagreement would be invisible until someone read the table.
 */
import type { MetricKey } from "./cross-venue-metric-keys.js";

/**
 * Whether a metric's observation window applies, and what it is when it does.
 *
 * Exactly three states, and no two of them may be inferred from each other.
 */
export type WindowObservation =
  /** The figure covers a stated period, e.g. a 24h volume. */
  | { readonly kind: "observed"; readonly label: string }
  /** The dimension does not apply to this metric, by explicit contract. */
  | { readonly kind: "not-applicable" }
  /** The figure covers some period the source did not name. */
  | { readonly kind: "unknown" };

/**
 * A figure that covers a stated period.
 *
 * The label is what the source itself says the period is, so it is quoted rather than
 * parsed into a duration this module would then have to defend.
 */
export function overWindow(label: string): WindowObservation {
  return { kind: "observed", label };
}

/**
 * The domain contract for a metric the window dimension does not apply to.
 *
 * Three metrics declare it, and each is a figure rather than a measurement over a period:
 * a current price, a current liquidity snapshot, and a fee rate. None of them becomes
 * comparable *because* of this declaration — the unit dimension still has to agree, and the
 * coverage rule still applies — and declaring it is not a way to silence a real difference.
 */
export const WINDOW_NOT_APPLICABLE: WindowObservation = { kind: "not-applicable" };

/** A figure that covers a period the source did not name. Leaves the dimension undecided. */
export const WINDOW_UNSTATED: WindowObservation = { kind: "unknown" };

/**
 * One observed metric on one side, reduced to what a comparison reads.
 *
 * `present: false` always carries a reason, so an absent figure can be explained rather
 * than rendered as a zero or a dash with no explanation.
 */
export type ObservedMetric = {
  readonly present: boolean;
  readonly value: string | null;
  readonly unit: string | null;
  /** Why the value is absent, when it is. Never empty on an absent metric. */
  readonly reason: string | null;
  /** Whether the figure covers a period, and which. Never a bare null. */
  readonly window: WindowObservation;
};

/** Every metric for one pool. */
export type MetricSet = Readonly<Record<MetricKey, ObservedMetric>>;

/**
 * A metric that is absent, with the reason the source gives for it.
 *
 * There is no figure, so there is no period it covers: the window dimension does not apply.
 * Only present readings are ever compared, so this value is never read as evidence.
 */
export function absentMetric(reason: string): ObservedMetric {
  return { present: false, value: null, unit: null, reason, window: WINDOW_NOT_APPLICABLE };
}

/** A metric that is present, with the unit and window it is expressed in. */
export function presentMetric(value: string, unit: string, window: WindowObservation): ObservedMetric {
  return { present: true, value, unit, reason: null, window };
}

/** Every metric absent for the same reason: a source that could not be read at all. */
export function allAbsent(reason: string): MetricSet {
  const metric = absentMetric(reason);
  return {
    price: metric,
    liquidity: metric,
    volume24h: metric,
    tradeActivity: metric,
    fee: metric,
    historical: metric,
  };
}

/**
 * The keys only the live bridge can supply.
 *
 * The committed snapshot records candles and a fee tier; it records no current price, no
 * liquidity, no 24h volume and no trade counts. So when neither source carries one of
 * these, the reason worth printing is the bridge's — the file was never going to have it.
 */
const LIVE_ONLY_KEYS: ReadonlySet<MetricKey> = new Set([
  "price",
  "liquidity",
  "volume24h",
  "tradeActivity",
]);

/** One metric from whichever source carries it, with a reason when neither does. */
function mergeOne(key: MetricKey, committed: ObservedMetric, live: ObservedMetric): ObservedMetric {
  if (live.present) return live;
  if (committed.present) return committed;

  // Neither carries it. For a live-only figure the bridge's reason is the real one; for a
  // recorded figure the snapshot's own reason is, because the file is where it lives.
  return LIVE_ONLY_KEYS.has(key) ? live : committed;
}

/**
 * What is known about one pool, from its committed snapshot and its live record together.
 *
 * A merge rather than a replacement, because the two sources carry different metrics: a
 * failed bridge call must not erase the fee tier and the recorded series, and a snapshot
 * with no fee tier must not erase a live one.
 */
export function mergeMetricSets(committed: MetricSet, live: MetricSet): MetricSet {
  return {
    price: mergeOne("price", committed.price, live.price),
    liquidity: mergeOne("liquidity", committed.liquidity, live.liquidity),
    volume24h: mergeOne("volume24h", committed.volume24h, live.volume24h),
    tradeActivity: mergeOne("tradeActivity", committed.tradeActivity, live.tradeActivity),
    fee: mergeOne("fee", committed.fee, live.fee),
    historical: mergeOne("historical", committed.historical, live.historical),
  };
}

/**
 * A USD figure, formatted from the API's decimal string.
 *
 * The string is kept as a string upstream because it carries more precision than a double;
 * formatting is a display concern, so the conversion happens here and the original is not
 * retained. An unparseable value is shown as it arrived rather than as `NaN`, because the
 * raw string is at least the truth about what the API said.
 */
export function formatUsd(decimal: string): string {
  const value = Number(decimal);
  if (!Number.isFinite(value)) return decimal;
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
