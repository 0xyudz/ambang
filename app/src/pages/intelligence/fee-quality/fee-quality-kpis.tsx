/**
 * Fee Quality's four headline figures, from the fee audit.
 *
 * ## Why these four and not a quality score
 *
 * The mockup leads with a *fee quality score*. No method in this build produces one — there is
 * no function that turns a fee into a grade, and inventing one here would be a new claim about a
 * position, made in the largest type on the screen. So the score is rendered as an absence
 * (`Unavailable`), and the four cards carry the four numbers the audit actually measured: the
 * tier the model charged against, the model's fee for the audited day, the tape's fee for the
 * same day, and how much of that day the tape actually saw.
 *
 * ## Why the two fees are separate cards and not one "gap"
 *
 * `feeGap` carries `gapUsd` and a ratio, and either would make a tidier single card. But the
 * ratio is `null` whenever the model charged nothing, and the gap is a **lower bound** whenever
 * the tape is a prefix — so a card headed "Gap" would need a footnote on every state to say
 * which of the two things its number is. Two cards, each labelled with the day and the direction
 * of its own bound, say the same thing without a footnote.
 *
 * ## Why an absent figure is a sentence
 *
 * A tape that was never recorded, a tape whose buckets all miss the band, and a pool with no fee
 * tier are three different findings. `auditFee` names each, and `feeAuditUnavailableLine` holds
 * the sentence. This module reuses it rather than writing a fourth wording for the same absence.
 */
import { formatPct, formatPctPoints } from "../../../../../core/format/pct.js";
import { formatUsd } from "../../../../../core/format/usd.js";
import { FEE_SOURCE_CLAIM } from "../../../../../core/format/fee-source.js";
import { feeAuditUnavailableLine } from "../../../../../core/format/fee-audit-copy.js";
import { Icon } from "../../../components/Icon.js";
import type { IconName } from "../../../components/Icon.js";
import type { Kpi } from "../../../components/Kpi.js";
import type { FeeAuditState } from "../../result/useFeeAudit.js";
import type { FeeTierSource } from "../../../../../core/types/pool-meta.js";
/** What the four cards are about, stated once so none of them can imply a wider window. */
const SCOPE = "One audited day, not the whole window: the newest candle in this snapshot.";

export type FeeQualityInput = {
  readonly audit: FeeAuditState;
  /** The tier the model charged, as a fraction. */
  readonly feeTier: number;
  /** Where that tier came from, or `null` when the snapshot recorded none. */
  readonly feeTierSource: FeeTierSource | null;
};

export function feeQualityKpis(input: FeeQualityInput): readonly Kpi[] {
  return [tierCard(input), modelCard(input), tapeCard(input), coverageCard(input)];
}

/**
 * The tier the model charged against, with its provenance.
 *
 * The provenance is the point of this card. A tier the provider measured, a tier this product
 * assumed from the venue's typical setting, and a tier the reader typed are the same number and
 * three different claims, and `FEE_SOURCE_CLAIM` is the one place that wording exists.
 *
 * ## Why the caller resolves the source and this does not
 *
 * `input.feeTierSource` comes from `feeTierSourceOf`, which mirrors the step that produced the
 * number. This card used to be handed `snapshot.pool.feeTier?.source` instead, and that field is
 * `null` for every Solana pool in the committed set — so a tier the reader had typed was reported
 * as unknown provenance. See `fee-tier-source.ts`.
 *
 * ## Why the claim is looked up defensively
 *
 * `feeTier.source` arrives from a committed JSON file, and a file is not a type. The union has
 * three members today, but a snapshot written by a later version — or hand-edited — could carry a
 * fourth, and `Record<FeeTierSource, string>` would then index to `undefined` and this card would
 * print the word "undefined" as provenance. A missing claim therefore falls back to a sentence
 * that says no source was resolved, which is true of the file rather than a leak of a JavaScript
 * value.
 */
function tierCard(input: FeeQualityInput): Kpi {
  const claim = input.feeTierSource === null ? null : claimFor(input.feeTierSource);

  return {
    icon: <Icon name="percent" />,
    label: "Fee tier charged",
    value: formatPct(input.feeTier, 2),
    note:
      claim === null
        ? "The tier this audit charged against. No source was resolved for it, so where it came from is unknown."
        : `The tier this audit charged against \u2014 ${claim}.`,
  };
}

/** The claim for a source the file recorded, or `null` when the table has no sentence for it. */
function claimFor(source: FeeTierSource): string | null {
  return FEE_SOURCE_CLAIM[source] ?? null;
}

/** The model's fee for the audited day. The estimate the tape is checked against. */
function modelCard(input: FeeQualityInput): Kpi {
  const audit = input.audit;
  if (audit.status === "loading") return absent("Model fee, audited day", "coins", PENDING);
  if (audit.status === "error") return absent("Model fee, audited day", "coins", readFailed(audit.message));
  if (audit.outcome.kind === "unavailable") {
    return absent("Model fee, audited day", "coins", feeAuditUnavailableLine(audit.outcome.reason));
  }

  return {
    icon: <Icon name="coins" />,
    label: "Model fee, audited day",
    value: formatUsd(audit.outcome.gap.estimatedUsd),
    note:
      "The daily model's fee for the audited day: volume \u00d7 tier \u00d7 this position's " +
      `share \u00d7 the fraction of the day's price span inside the band. ${SCOPE}`,
  };
}

/**
 * The tape's fee for the same band and day.
 *
 * `complete` decides the wording, not the number: a prefix tape sums a subset of the day's
 * trades, so its total is a floor. Printing it as a total would understate what the position
 * earned and overstate how wrong the model was.
 */
function tapeCard(input: FeeQualityInput): Kpi {
  const audit = input.audit;
  if (audit.status === "loading") return absent("Tape fee, audited day", "chart", PENDING);
  if (audit.status === "error") return absent("Tape fee, audited day", "chart", readFailed(audit.message));
  if (audit.outcome.kind === "unavailable") {
    return absent("Tape fee, audited day", "chart", feeAuditUnavailableLine(audit.outcome.reason));
  }

  const { measured } = audit.outcome;
  const bound = measured.complete ? "" : "At least ";

  return {
    icon: <Icon name="chart" />,
    label: "Tape fee, audited day",
    value: `${bound}${formatUsd(measured.feeUsd)}`,
    note: measured.complete
      ? `Every recorded trade for the day, priced into the band. ${SCOPE}`
      : `The tape stopped at its page limit, so this is a floor rather than a total. ${SCOPE}`,
  };
}

/**
 * How much of the day's candle volume the tape saw.
 *
 * The cause is in the note because the percentage alone cannot distinguish a complete tape from a
 * prefix that happens to sum to the same volume. `no-candle-volume` has no denominator at all, so
 * it is a sentence rather than a figure.
 */
function coverageCard(input: FeeQualityInput): Kpi {
  const audit = input.audit;
  if (audit.status === "loading") return absent("Tape coverage of the day", "shield", PENDING);
  if (audit.status === "error") {
    return absent("Tape coverage of the day", "shield", readFailed(audit.message));
  }
  if (audit.outcome.kind === "unavailable") {
    return absent("Tape coverage of the day", "shield", feeAuditUnavailableLine(audit.outcome.reason));
  }

  const { coverage } = audit.outcome.measured;
  if (coverage.clamped === null) {
    return absent(
      "Tape coverage of the day",
      "shield",
      "The candle for this day records no volume, so there is no denominator to compare the tape against.",
    );
  }

  return {
    icon: <Icon name="shield" />,
    label: "Tape coverage of the day",
    value: formatPct(coverage.clamped, 1),
    note: coverageNote(coverage.cause, coverage.exceededOne),
  };
}

const PENDING = "Reading the recorded trades for this pool and day\u2026";

function readFailed(message: string): string {
  return `Not measured: the recorded tape could not be read \u2014 ${message}`;
}

/** One sentence per cause, because the percentage alone cannot name which one happened. */
function coverageNote(cause: "prefix" | "measurement-residue", exceededOne: boolean): string {
  if (cause === "prefix") {
    return (
      "The tape stopped at its page quota, so it is a prefix of the day and every tape figure " +
      "beside it is a floor."
    );
  }
  if (exceededOne) {
    return (
      "The tape is complete and sums to slightly more than the candle volume: the two come from " +
      "separate pipelines, so a small excess is a measurement difference rather than a day that " +
      "traded more than it held."
    );
  }

  return "The tape is complete, so the tape fee beside it is a measurement rather than a floor.";
}

/** A card with no figure, its reason visible and its scope still stated. */
function absent(label: string, icon: IconName, reason: string): Kpi {
  return {
    icon: <Icon name={icon} />,
    label,
    value: null,
    absent: reason.replace(/\s+/g, " ").trim(),
    note: SCOPE,
  };
}

/** The band the two fees describe, as one sentence, or a sentence saying there is none. */
export function bandLine(bounds: { readonly lower: number; readonly upper: number } | null): string {
  if (bounds === null) return "No band was built, so nothing was audited.";

  const mid = (bounds.lower + bounds.upper) / 2;
  const halfWidth = ((bounds.upper - bounds.lower) / 2 / mid) * 100;

  return `The band both fees describe: \u00b1${formatPctPoints(halfWidth, 0)} around the window's entry price.`;
}
