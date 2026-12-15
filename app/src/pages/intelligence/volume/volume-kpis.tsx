/**
 * Volume by Price's four headline figures, from one recorded day of trades.
 *
 * ## Why these four and not a value area
 *
 * The mockup leads with a "value area" — the price range holding some percentage of the day's
 * volume — and a "point of control". A value area is a *defined* statistic: it needs a
 * percentage chosen in advance and a rule for growing the range outward from the peak, and this
 * build has no such function. Printing one would be inventing a method on a screen.
 *
 * The point of control is different: "the price at which the most volume traded" is a direct
 * reading of the recording, with no threshold and no growth rule. It is here, and it is labelled
 * as what it is — the busiest bucket, **not** a support level, because a tape says where volume
 * went and says nothing about where price will stop.
 *
 * The other three are the day's recorded volume, how much of the day's candle volume the
 * recording actually saw, and — when the link carries a position — how much of the tape's
 * volume traded inside that position's band.
 *
 * ## Why the bounds are stated on every figure
 *
 * `complete: false` means the recording is a prefix of the day, so every total derived from it
 * is a floor. The word "At least" travels with the number rather than sitting in a note, because
 * a reader who skims the four cards must not read a floor as a total.
 */
import { formatPct } from "../../../../../core/format/pct.js";
import { formatPriceAt } from "../../../../../core/format/price-resolution.js";
import { formatUsd } from "../../../../../core/format/usd.js";
import { tapeCoverage } from "../../../../../core/engine/tape/tape-coverage.js";
import { volumeInBand } from "../../../../../core/engine/fees/measured-fee.js";
import { Icon } from "../../../components/Icon.js";
import { absentKpis, SCOPE } from "./volume-absent.js";
import type { Kpi } from "../../../components/Kpi.js";
import type { TapeState } from "./useTape.js";
import type { Tape } from "../../../../../core/types/tape.js";

export type VolumeInput = {
  readonly tape: TapeState;
  /** The band the position's range covers, or `null` when the link carried no position. */
  readonly band: { readonly lower: number; readonly upper: number } | null;
};

export function volumeKpis(input: VolumeInput): readonly Kpi[] {
  if (input.tape.status !== "ready") return absentKpis(input.tape);

  const tape = input.tape.tape;

  return [recordedCard(tape), busiestCard(tape), coverageCard(tape), bandCard(tape, input.band)];
}

/** Everything the recording holds, in USD. A floor whenever the tape is a prefix. */
function recordedCard(tape: Tape): Kpi {
  const total = sum(tape.histogram.volumes);
  const bound = tape.complete ? "" : "At least ";

  return {
    icon: <Icon name="coins" />,
    label: "Volume recorded",
    value: `${bound}${formatUsd(total)}`,
    note: tape.complete
      ? `Every trade this recording kept, summed across ${String(tape.histogram.volumes.length)} price buckets. ${SCOPE}`
      : `The recording stopped at its page quota, so this is a floor rather than the day's total. ${SCOPE}`,
  };
}

/**
 * The price at which the most volume traded.
 *
 * The figure is the **middle of one recording bucket**, and the note says so: a bucket is a
 * ten-thousandth of the day's open, so the busiest price is known to that width and not more
 * precisely. Reporting it to more decimals would claim a resolution the file does not have.
 *
 * ## Why this is not a support level
 *
 * The tape says where volume went. It says nothing about resting orders, about price stopping
 * there, or about the future — and the note refuses all three, because "the price with the most
 * volume" is the sentence most easily read as "the price that will hold".
 */
function busiestCard(tape: Tape): Kpi {
  const peak = busiestBucket(tape);

  if (peak === null) {
    return {
      icon: <Icon name="chart" />,
      label: "Busiest price",
      value: null,
      absent: "Every recorded bucket is empty, so no price carried volume.",
      note: SCOPE,
    };
  }

  return {
    icon: <Icon name="chart" />,
    label: "Busiest price",
    value: formatPriceAt(peak.price, tape.histogram.bucketPrice),
    note:
      `The middle of the bucket that carried the most volume (${formatUsd(peak.volumeUsd)}). ` +
      `Prices in this recording are resolved to ${formatPriceAt(tape.histogram.bucketPrice, tape.histogram.bucketPrice)} ` +
      `buckets, so that is how precisely this figure is known. This is where volume went, not a ` +
      `support level: the tape records no resting orders. ${SCOPE}`,
  };
}

/**
 * How much of the day's candle volume the recording saw.
 *
 * The percentage is a property of two independent measurements — the exchange's own candle
 * total and this product's paged trade fetch — so it is stated with its cause rather than as a
 * quality judgement. `no-candle-volume` has no denominator at all and is a sentence.
 */
function coverageCard(tape: Tape): Kpi {
  const coverage = tapeCoverage({
    tapeVolumeUsd: sum(tape.histogram.volumes),
    candleVolumeUsd: tape.candle.volumeUsd,
    complete: tape.complete,
  });

  if (coverage.clamped === null) {
    return {
      icon: <Icon name="shield" />,
      label: "Tape coverage of the day",
      value: null,
      absent:
        "This day's candle records no volume, so there is no denominator to compare the tape against.",
      note: SCOPE,
    };
  }

  return {
    icon: <Icon name="shield" />,
    label: "Tape coverage of the day",
    value: formatPct(coverage.clamped, 1),
    note: `${coverageNote(coverage.cause)} The candle total for ${tape.date} was ${formatUsd(tape.candle.volumeUsd)}.`,
  };
}

/** The volume that traded inside the position's band, when a band came with the link. */
function bandCard(tape: Tape, band: { readonly lower: number; readonly upper: number } | null): Kpi {
  if (band === null) {
    return {
      icon: <Icon name="grid" />,
      label: "Volume inside this band",
      value: null,
      absent:
        "No position came with this link, so there is no band to measure against. Open this " +
        "screen from a configured position and the band travels with it.",
      note: SCOPE,
    };
  }

  const inside = volumeInBand(tape, band.lower, band.upper);
  const bound = tape.complete ? "" : "At least ";

  return {
    icon: <Icon name="grid" />,
    label: "Volume inside this band",
    value: `${bound}${formatUsd(inside)}`,
    note:
      `Buckets lying wholly inside [${formatPriceAt(band.lower, tape.histogram.bucketPrice)}, ` +
      `${formatPriceAt(band.upper, tape.histogram.bucketPrice)}]. ` +
      `A bucket straddling a bound is excluded rather than split, so this is a floor on the ` +
      `band's share. ${SCOPE}`,
  };
}

/** The bucket carrying the most volume, with its midpoint, or `null` when nothing traded. */
export function busiestBucket(
  tape: Tape,
): { readonly price: number; readonly volumeUsd: number } | null {
  const { minPrice, bucketPrice, volumes } = tape.histogram;
  let best = -1;
  let bestVolume = 0;

  for (let index = 0; index < volumes.length; index += 1) {
    const volume = volumes[index] ?? 0;
    if (volume > bestVolume) {
      best = index;
      bestVolume = volume;
    }
  }

  if (best < 0) return null;

  return { price: minPrice + (best + 0.5) * bucketPrice, volumeUsd: bestVolume };
}

function coverageNote(cause: "prefix" | "measurement-residue" | "no-candle-volume"): string {
  if (cause === "prefix") {
    return "The recording stopped at its page quota, so it is a prefix of the day and every volume figure beside it is a floor.";
  }
  if (cause === "no-candle-volume") {
    return "The candle for this day records no volume.";
  }

  return "The recording is complete; the small difference from the candle total is the ordinary gap between two measurement pipelines.";
}

function sum(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += value;

  return total;
}
