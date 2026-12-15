/**
 * The figures a pool card prints, and the sentence behind each absence.
 *
 * ## Why these are functions rather than inline expressions
 *
 * Every one of them has three cases — no snapshot yet, a snapshot that does not carry
 * the value, and a value — and each case needs its own reason. Inlined, the reasons
 * drift: one card says "not loaded" and another says nothing at all, and a reader
 * cannot tell an absent measurement from a zero. Here there is one wording per absence.
 *
 * ## Why `0` is never a fallback
 *
 * A zero is a measurement. `reserveInUsd: "0"` would be a pool with no liquidity, and
 * rendering that for a missing file is the product lying about a real pool. Every
 * branch below returns either a formatted number or a `MissingValue` carrying why.
 */
import { FEE_SOURCE_SHORT } from "../../../../core/format/fee-source.js";
import { formatPct } from "../../../../core/format/pct.js";
import {
  formatMissing,
  formatUsdCompact,
  missing,
  type MissingValue,
} from "../../../../core/format/usd.js";
import { prefillFeeTier } from "../../state/fee-prefill.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** A dash or a figure, depending on what the data supports. */
export type Figure = string | MissingValue;

const NOT_LOADED = "Snapshot not loaded yet.";

export function tvlFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing(NOT_LOADED);
  // `reserveInUsd` is a string so the engine never loses precision. A compact display
  // figure does not need that precision, and this value is never fed back to the engine.
  const value = Number(snapshot.pool.reserveInUsd);
  if (!Number.isFinite(value)) return missing("TVL is not available from the API.");
  return formatUsdCompact(value);
}

export function volumeFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing(NOT_LOADED);
  const last = snapshot.series.day.at(-1);
  if (last === undefined) return missing("The snapshot has no candle.");
  return formatUsdCompact(last[5]);
}

export function ageFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing(NOT_LOADED);
  const createdAt = snapshot.pool.poolCreatedAt;
  if (createdAt === null) return missing("Pool age is not available from the API.");

  const days = daysBetween(createdAt, snapshot.fetchedAt);
  if (days === null) return missing("The pool creation date cannot be read.");
  return `${days} days`;
}

/**
 * The fee tier as a figure and, separately, where it came from.
 *
 * The source is not optional: `0.30%` alone would read as this pool's recorded tier,
 * and for every Solana pool sampled the API recorded none. `prefillFeeTier` resolves the
 * venue-typical tier, and the label says so.
 *
 * ## Why the provenance is a second value and not a parenthesis
 *
 * A figure cell holds a number. `0.30% (a typical tier for this venue)` is a sentence, and
 * on a five-up row it is three times the width of every other cell — so on a phone it
 * wrapped to three lines while its neighbours stayed one, and the row became ragged for a
 * reason that had nothing to do with the data. The provenance is still printed, one line
 * under the number, where a caption belongs. Nothing is dropped: the card says the same
 * two things, in the order a reader needs them.
 */
export type FeeParts = {
  /** The percentage alone, or the dash-and-reason when there is no tier. */
  readonly figure: Figure;
  /**
   * The provenance as the parenthetical fragment it has always been
   * (`(a typical tier for this venue)`), or `null` when there is no figure to qualify.
   *
   * The parentheses travel with the note rather than being added by the renderer: the
   * fragment is the *claim* — "this is not this pool's tier" — and a caption that read
   * `a typical tier for this venue` under a number would be the same words making a
   * weaker point.
   */
  readonly note: string | null;
};

export function feeParts(snapshot: Snapshot | null): FeeParts {
  if (snapshot === null) return { figure: missing(NOT_LOADED), note: null };

  const fee = prefillFeeTier(snapshot);
  if (fee === null) {
    return {
      figure: missing(
        "No fee tier from the API and no typical tier recorded for this venue. " +
          "Open the pool to enter its tier.",
      ),
      note: null,
    };
  }

  return { figure: formatPct(fee.value), note: `(${FEE_SOURCE_SHORT[fee.source]})` };
}

/**
 * The fee as one string, for a surface that has no room for a caption.
 *
 * Composed from `feeParts` rather than written a second time, so the two can never
 * disagree about the number or the claim behind it. The parenthesised form is what the
 * tests pin and what a single-line context gets.
 */
export function feeFigure(snapshot: Snapshot | null): Figure {
  const parts = feeParts(snapshot);
  if (typeof parts.figure !== "string") return parts.figure;
  return parts.note === null ? parts.figure : `${parts.figure} ${parts.note}`;
}

/** The hourly series, as a figure: a row count, or the reason there is none. */
export function hourlyFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing(NOT_LOADED);
  const rows = snapshot.series.hour?.length ?? 0;
  if (rows === 0) {
    return missing(
      "No hourly series was recorded for this pool. The daily series is the only one available.",
    );
  }
  return `${rows} rows`;
}

export function daysBetween(startIso: string, endIso: string): number | null {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

export { formatMissing };
