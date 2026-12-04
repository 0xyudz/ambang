/**
 * The trading-hours panel, as sentences.
 *
 * ## What this panel is allowed to claim
 *
 * It reports **when the volume was**, and nothing else. It does not say a pool is
 * a stock pool, because the measurement does not support that: on 2026-12-04 the
 * most concentrated pool measured was PancakeSwap USDT/USDC at 77.4% of volume in
 * its top four hours, which is more concentrated than any tokenized equity. The
 * profile is a property of the pool, not of the asset class.
 *
 * It also does not say the fee estimate is wrong. It says the estimate rests on a
 * day being spread evenly, and prints the measurement a reader needs to judge how
 * much that matters here. The Fee Audit panel is where the estimate is checked
 * against trades; this panel is where the assumption underneath it is exposed.
 *
 * ## Why the refusal is a table
 *
 * Four reasons, each needing a sentence long enough that a `switch` would exceed
 * the complexity budget. The table also makes the set exhaustive: a new reason is
 * a compile error rather than a missing case.
 */
import { labelledLine } from "./labelled-line.js";
import { formatPct, formatPctPoints, formatRatio } from "./pct.js";
import { formatUsdCompact } from "./usd.js";
import type {
  HourBucket,
  HourProfileOutcome,
  TradingHoursProfile,
  TradingHoursUnavailable,
} from "../types/trading-hours.js";

/** Formats a UTC hour as `13:00–14:00 UTC`. */
function hourSpan(hour: number): string {
  const next = (hour + 1) % 24;
  return `${String(hour).padStart(2, "0")}:00–${String(next).padStart(2, "0")}:00 UTC`;
}

/** A comma-separated list of hour spans, in the order given. */
function hourList(buckets: readonly HourBucket[]): string {
  return buckets.map((bucket) => hourSpan(bucket.hour)).join(", ");
}

/**
 * The headline: how much of the volume lands in the busiest hours.
 *
 * The share is the claim and the hours are the evidence, so the share comes first.
 * A reader who stops after this line still has the number that matters.
 */
export function concentrationLine(profile: TradingHoursProfile): string {
  return labelledLine(
    "Hours",
    `${formatPct(profile.topShare, 1)} of this pool's volume lands in its ` +
      `${profile.topHours.length} busiest hours — ${hourList(profile.topHours)}`,
  );
}

/**
 * How far apart the busiest and quietest hours are.
 *
 * An infinite ratio is a real state (an hour with no volume at all) and is
 * reported as such rather than as a large factor, because `Infinityx` is not a
 * number a reader can use.
 */
export function spreadLine(profile: TradingHoursProfile): string {
  const peak = formatUsdCompact(profile.peak.meanVolumeUsd);
  const quiet = formatUsdCompact(profile.quiet.meanVolumeUsd);

  if (!Number.isFinite(profile.ratio)) {
    return labelledLine(
      "Spread",
      `the busiest hour, ${hourSpan(profile.peak.hour)}, trades ${peak} per candle and the ` +
        `quietest, ${hourSpan(profile.quiet.hour)}, traded nothing at all`,
    );
  }

  return labelledLine(
    "Spread",
    `the busiest hour, ${hourSpan(profile.peak.hour)}, trades ${formatRatio(profile.ratio)} ` +
      `the volume per candle of the quietest, ${hourSpan(profile.quiet.hour)} ` +
      `(${peak} against ${quiet})`,
  );
}

/**
 * What this means for the fee estimate, in one clause.
 *
 * The connection is stated as a limitation of the model, not as an error in this
 * pool: `fractionInRange` spreads a day's volume across the day, so a pool whose
 * volume is concentrated is one where a daily close says less. That is true of the
 * model regardless of what the concentration is caused by.
 */
export function hoursCaveatLine(profile: TradingHoursProfile): string {
  const hours =
    profile.hoursToHalf === 1
      ? "a single hour"
      : `${profile.hoursToHalf} hours`;

  return labelledLine(
    "Caveat",
    `the fee model spreads each day's volume evenly across it, and here half of it happens ` +
      `in ${hours} — so a single daily close says less about this pool's fee than the ` +
      "model assumes. This qualifies the estimate; it does not correct it.",
  );
}

/** How many candles the profile was built from, so its weight is visible. */
export function sampleLine(profile: TradingHoursProfile): string {
  return labelledLine(
    "Sample",
    `${profile.candleCount} hourly candles, grouped into ${profile.buckets.length} UTC hours; ` +
      "hours are ranked by volume per candle, so an hour with more observations is not favoured",
  );
}

/**
 * Why the profile could not be built.
 *
 * `no-hourly-series` is the ordinary case for a snapshot recorded before the
 * hourly series existed, and the sentence says so rather than implying a failure.
 */
const UNAVAILABLE_CLAIM: Readonly<Record<TradingHoursUnavailable, string>> = {
  "no-hourly-series":
    "Not measured: this snapshot has no hourly series, so the shape of the trading day cannot " +
    "be described. Daily candles say nothing about which hours the volume landed in.",
  "too-few-candles":
    "Not measured: the hourly series is too short to describe a trading day. A profile from a " +
    "handful of candles would look as authoritative as one built from a thousand.",
  "no-volume":
    "Not measured: the hourly series records no volume, so there is no shape to describe.",
  "too-few-hours":
    "Not measured: too few UTC hours carry any volume, so there is no daily shape to compare.",
};

export function hoursUnavailableLine(reason: TradingHoursUnavailable): string {
  return labelledLine("Hours", UNAVAILABLE_CLAIM[reason]);
}

/** Every line the panel shows, in the order the reader needs them. */
export function tradingHoursLines(outcome: HourProfileOutcome): readonly string[] {
  if (outcome.kind === "unavailable") return [hoursUnavailableLine(outcome.reason)];

  const { profile } = outcome;
  return [
    concentrationLine(profile),
    spreadLine(profile),
    hoursCaveatLine(profile),
    sampleLine(profile),
  ];
}

/**
 * The disclosure above the lines: what this panel is and is not.
 *
 * Stated in the panel rather than only in the methodology page because the number
 * is easy to over-read. "77% of volume in four hours" invites the conclusion "so
 * this is a stock", and the measurement explicitly does not support that.
 */
export const HOURS_DISCLOSURE =
  "The fee estimate treats a day as evenly traded. This shows how unevenly it actually " +
  "traded, from the hourly series in this snapshot. Concentration is a property of the " +
  "pool, not of what it holds: the most concentrated pool measured here is a stablecoin " +
  "pair. This does not change any figure on the card.";

/** Formats an hour for a chart axis label, e.g. `13`. */
export function hourLabel(hour: number): string {
  return String(hour).padStart(2, "0");
}

/** The band label for a share, used in the chart's readout. */
export function shareLabel(share: number): string {
  return formatPctPoints(share * 100, 1);
}
