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
 */
import type { Tape } from "../../../core/types/tape.js";

export function isTape(value: unknown): value is Tape {
  if (!isRecord(value)) return false;
  if (!isHistogram(value.histogram)) return false;
  if (!isCandle(value.candle)) return false;
  if (!isSpan(value.span)) return false;

  const checks: readonly (readonly [boolean, string])[] = [
    [value.schemaVersion === 1, "schemaVersion"],
    [typeof value.network === "string", "network"],
    [typeof value.pool === "string", "pool"],
    [typeof value.date === "string", "date"],
    [typeof value.fetchedAt === "string", "fetchedAt"],
    [typeof value.complete === "boolean", "complete"],
    [isCount(value.pages), "pages"],
    [isCount(value.trades), "trades"],
    [isCount(value.anomalous), "anomalous"],
  ];

  return checks.every(([holds]) => holds);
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

  const checks: readonly (readonly [boolean, string])[] = [
    [isPositive(value.anchor), "anchor"],
    [isPositive(value.minPrice), "minPrice"],
    [isPositive(value.bucketPrice), "bucketPrice"],
    [value.volumes.every(isVolume), "volumes"],
  ];

  return checks.every(([holds]) => holds);
}

function isCandle(value: unknown): boolean {
  if (!isRecord(value)) return false;

  const checks: readonly (readonly [boolean, string])[] = [
    [isPositive(value.open), "open"],
    [isPositive(value.high), "high"],
    [isPositive(value.low), "low"],
    [isPositive(value.close), "close"],
    [isVolume(value.volumeUsd), "volumeUsd"],
  ];

  return checks.every(([holds]) => holds);
}

function isSpan(value: unknown): boolean {
  if (!isRecord(value)) return false;

  return (
    (value.firstTs === null || typeof value.firstTs === "string") &&
    (value.lastTs === null || typeof value.lastTs === "string")
  );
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
