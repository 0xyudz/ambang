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
 * The fee tier, with where it came from in parentheses.
 *
 * The source is not optional: `0.30%` alone would read as this pool's recorded tier,
 * and for every Solana pool sampled the API recorded none. `prefillFeeTier` resolves the
 * venue-typical tier, and the label says so.
 */
export function feeFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing(NOT_LOADED);
  const fee = prefillFeeTier(snapshot);
  if (fee === null) {
    return missing(
      "No fee tier from the API and no typical tier recorded for this venue. " +
        "Open the pool to enter its tier.",
    );
  }
  return `${formatPct(fee.value)} (${FEE_SOURCE_SHORT[fee.source]})`;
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
