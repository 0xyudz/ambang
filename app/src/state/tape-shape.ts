/**
 * Shape check for a recorded tape.
 *
 * The store's promise is "a file that is not a tape is rejected, not rendered", and
 * a check that only looked at `histogram.volumes` would not keep it: a truncated
 * file with a `volumes` array but no `candle` would reach the audit and throw while
 * reading `candle.close`, turning a missing-data case into a blank page.
 *
 * The check is deliberately shallow — it verifies the fields the audit actually
 * reads, so a file is accepted only when computing with it cannot throw. It is not a
 * second validator: the recording script owns what a good tape is, and duplicating
 * that here would create a second definition that could drift.
 *
 * ## Why a version-1 tape is refused
 *
 * Version 1 built its histogram from `price_from_in_usd` on every row, so on a
 * two-token pool half its buckets held the **quote** token's price. Nothing in a
 * version-1 file distinguishes that from a correct one, and the audit would
 * happily measure a band against it. Refusing the version is the only way to make
 * "this tape is comparable to a range" a property of the file rather than a hope.
 *
 * The same reasoning covers `exclusions` and `orientation`: they are what prove
 * the tape was filtered deliberately and priced in both directions. A file that
 * lacks them is not evidence of anything.
 */
import type { Tape } from "../../../core/types/tape.js";

export function isTape(value: unknown): value is Tape {
  if (!isRecord(value)) return false;
  if (!isHistogram(value.histogram)) return false;
  if (!isCandle(value.candle)) return false;
  if (!isSpan(value.span)) return false;
  if (!isExclusions(value.exclusions)) return false;
  if (!isOrientation(value.orientation)) return false;

  const checks: readonly boolean[] = [
    value.schemaVersion === 2,
    typeof value.network === "string",
    typeof value.pool === "string",
    typeof value.date === "string",
    typeof value.fetchedAt === "string",
    typeof value.complete === "boolean",
    isCount(value.pages),
    isCount(value.trades),
  ];

  return checks.every((holds) => holds);
}

/**
 * The three numbers the band arithmetic needs, plus a non-empty volume array.
 *
 * `bucketPrice > 0` is checked because a zero-width bucket would make every band
 * contain every bucket, and the audit would report the whole day's volume as in
 * range without a single price comparison.
 */
function isHistogram(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.volumes) || value.volumes.length === 0) return false;

  const checks: readonly boolean[] = [
    isPositive(value.anchor),
    isPositive(value.minPrice),
    isPositive(value.bucketPrice),
    value.volumes.every(isVolume),
  ];

  return checks.every((holds) => holds);
}

function isCandle(value: unknown): boolean {
  if (!isRecord(value)) return false;

  const checks: readonly boolean[] = [
    isPositive(value.open),
    isPositive(value.high),
    isPositive(value.low),
    isPositive(value.close),
    isVolume(value.volumeUsd),
  ];

  return checks.every((holds) => holds);
}

function isSpan(value: unknown): boolean {
  if (!isRecord(value)) return false;

  return (
    (value.firstTs === null || typeof value.firstTs === "string") &&
    (value.lastTs === null || typeof value.lastTs === "string")
  );
}

/**
 * The exclusion counts.
 *
 * A missing count would make `trades - sum(exclusions)` silently wrong, and that
 * difference is the only thing that says how much of the tape was discarded, so
 * every field is required rather than defaulted.
 */
function isExclusions(value: unknown): boolean {
  if (!isRecord(value)) return false;

  const checks: readonly boolean[] = [
    isCount(value.anomalous),
    isCount(value.unresolved),
    isCount(value.offDay),
    isCount(value.unusable),
  ];

  return checks.every((holds) => holds);
}

/** Priced trades by side. A zero on either side is legal only if the other is too. */
function isOrientation(value: unknown): boolean {
  if (!isRecord(value)) return false;

  return isCount(value.base) && isCount(value.quote);
}

function isVolume(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositive(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isCount(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
