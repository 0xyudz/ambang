/**
 * The Trading Behaviour section: when this pool's volume actually happens.
 *
 * ## Why this section exists next to the fee card
 *
 * The fee estimate is `volume * feeTier * share * fractionInRange`, and `fractionInRange` treats a
 * day's price span as if time were spread evenly across it. That assumption has a second one under
 * it — that the day's *volume* is uniform too — and the hourly profile is the measurement that makes
 * the second one checkable. So the section reports **when the volume was**, and never that the fee
 * is wrong: the panel's own copy states that distinction and this section does not depart from it.
 *
 * ## Why this section draws bars and not `HoursChart`
 *
 * It used to claim in this comment that it reused `HoursChart`. It does not, and the claim was
 * wrong: the section is three cards, each of which draws the handful of hours its own sentence
 * names, and `HoursChart` — the 760 x 360 drawing of all 24 hours — is what the Advanced view's
 * hours panel renders.
 *
 * That is the right split rather than a duplication to be fixed. A card is read at a glance and
 * answers one question; the full day's shape is a different reading, it needs a figure-sized
 * element in a grid of 279px cards, and it is one click away through "Open the evidence". What
 * would be wrong is the two disagreeing about the peak, so the bars are built from the profile's
 * own `topHours` and `peak`/`quiet` — the same objects `HoursChart` is handed — rather than
 * re-ranked here. See `dashboard-types.ts` for why the card and the table are one object
 * formatted twice.
 *
 * ## Why the bars are per-candle and not per-hour totals
 *
 * An hour with more candles would otherwise look busier than an hour with fewer, which is a fact
 * about the recording and not about the pool. The profile ranks by volume per candle for exactly
 * this reason, and the card's value note says so.
 */
import { TOP_HOURS } from "../../../../../core/engine/hours/trading-hours.js";
import { formatPct, formatRatio } from "../../../../../core/format/pct.js";
import { formatUsdCompact } from "../../../../../core/format/usd.js";
import { panelSentence } from "./dashboard-text.js";
import type { DashboardBar, DashboardCard } from "./dashboard-types.js";
import type { TradingHoursPanel } from "../../hours/trading-hours-lines.js";
import type { HourBucket, HourProfileOutcome, TradingHoursProfile } from "../../../../../core/types/trading-hours.js";

export type TradingBehaviourInput = {
  readonly outcome: HourProfileOutcome;
  readonly hours: TradingHoursPanel;
};

export function tradingBehaviourCards(input: TradingBehaviourInput): readonly DashboardCard[] {
  return [busiestHoursCard(input), peakSpreadCard(input), sampleCard(input)];
}

/** How much of the day's volume lands in the busiest hours. */
function busiestHoursCard(input: TradingBehaviourInput): DashboardCard {
  const profile = input.hours.profile;
  if (profile === null) return unavailableHoursCard(input, "hour-share");

  return {
    key: "hours-concentration",
    title: "Busiest-hour concentration",
    value: formatPct(profile.topShare, 1),
    valueNote: `in ${String(profile.topHours.length)} busiest hours`,
    interpretation:
      `Half of this pool's volume happens in ${String(profile.hoursToHalf)} ` +
      `${profile.hoursToHalf === 1 ? "hour" : "hours"}, so a single daily close says less about its fee than the model assumes.`,
    availability:
      "This qualifies the fee estimate; it does not correct it. Concentration is a property of the pool, not of the asset class — the most concentrated pool measured here is a stablecoin pair.",
    available: true,
    bars: hourBars(profile.topHours),
    detailId: "hours",
  };
}

/** How far the busiest hour trades from the quietest, per candle. */
function peakSpreadCard(input: TradingBehaviourInput): DashboardCard {
  const profile = input.hours.profile;
  if (profile === null) return unavailableHoursCard(input, "hour-spread");

  return {
    key: "hours-spread",
    title: "Busiest against quietest hour",
    value: Number.isFinite(profile.ratio) ? formatRatio(profile.ratio) : "No quiet hour",
    valueNote: "volume per candle",
    interpretation: `The busiest hour trades ${formatUsdCompact(profile.peak.meanVolumeUsd)} per candle against ${formatUsdCompact(profile.quiet.meanVolumeUsd)} in the quietest.`,
    availability:
      "Volume per candle, so an hour with more observations is not favoured. A quiet hour that traded nothing at all is reported as such rather than as a large factor.",
    available: true,
    bars: hourBars([profile.peak, profile.quiet]),
    detailId: "hours",
  };
}

/** What the profile was built from, so its weight is visible. */
function sampleCard(input: TradingBehaviourInput): DashboardCard {
  const profile = input.hours.profile;
  if (profile === null) return unavailableHoursCard(input, "hour-sample");

  return {
    key: "hours-sample",
    title: "Hourly sample",
    value: `${String(profile.candleCount)}`,
    valueNote: `candles across ${String(profile.buckets.length)} UTC hours`,
    interpretation:
      "The number of hourly candles behind the profile, which is what decides how much a shape measured on one day can say.",
    availability:
      "Snapshots recorded before the hourly series existed carry none, and the panel says so rather than drawing an empty chart.",
    available: true,
    bars: [],
    detailId: "hours",
  };
}

/**
 * A card for a measurement that does not exist, carrying the panel's own reason.
 *
 * The three hour cards share one profile, so when it is absent all three are absent for the same
 * stated reason. Each still renders: a card that disappeared would leave the section looking like
 * the pool simply has no shape.
 */
function unavailableHoursCard(input: TradingBehaviourInput, key: string): DashboardCard {
  return {
    key,
    title: HOUR_TITLES[key] ?? "Trading hours",
    value: "\u2014",
    valueNote: null,
    interpretation:
      "When this pool's volume actually happens, which is the measurement that makes the fee model's even-spread assumption checkable.",
    availability: panelSentence(
      input.hours.lines[0]?.text ?? "The hourly profile could not be built from this snapshot.",
    ),
    available: false,
    bars: [],
    detailId: "hours",
  };
}

const HOUR_TITLES: Readonly<Record<string, string>> = {
  "hour-share": "Busiest-hour concentration",
  "hour-spread": "Busiest against quietest hour",
  "hour-sample": "Hourly sample",
};

/**
 * The busiest hours as bars, scaled to the busiest so the comparison is the shape of the day.
 *
 * The bar length is `meanVolumeUsd` against the peak's own mean, not a share of total volume: the
 * card is showing which hours are busy relative to each other, and a share-of-total bar for a
 * single hour would be a few percent and look flat.
 *
 * ## Why this no longer slices the list
 *
 * It used to cut the array at a local `MAX_HOUR_BARS = 4`. `topHours` is *already* `TOP_HOURS`
 * long — `core/engine/hours/trading-hours.ts` ranks and slices it — so the cut never removed
 * anything, and it silently duplicated a limit that lives in the engine. Worse, the same helper is
 * called with `[peak, quiet]`, where a slice of four was a no-op that read like a guard.
 *
 * The cap is now the engine's own constant, used as an assertion rather than a transformation:
 * if `TOP_HOURS` ever grows, the card would print more bars than the sentence above it claims, and
 * this is where that would be noticed.
 */
function hourBars(buckets: readonly HourBucket[]): readonly DashboardBar[] {
  const peak = Math.max(...buckets.map((bucket) => bucket.meanVolumeUsd), 0);
  if (!(peak > 0)) return [];

  // The two call shapes are the ranked top hours (at most `TOP_HOURS`) and the peak/quiet pair.
  // Anything longer means this helper was handed a set the engine never produces, and the card
  // would print more bars than the sentence above it names.
  if (buckets.length > TOP_HOURS) {
    throw new RangeError(
      `hourBars: expected at most ${String(TOP_HOURS)} hours, got ${String(buckets.length)}.`,
    );
  }

  return buckets.map((bucket) => ({
    key: `hour-${String(bucket.hour)}`,
    label: `${String(bucket.hour).padStart(2, "0")}:00 UTC`,
    hint: `${String(bucket.hour).padStart(2, "0")}:00\u2013${String(bucket.hour).padStart(2, "0")}:59 UTC`,
    value: formatUsdCompact(bucket.meanVolumeUsd),
    pct: (bucket.meanVolumeUsd / peak) * 100,
    emphasis: false,
  }));
}

/** Re-exported for the section's bar renderer. */
export type { TradingHoursProfile };
