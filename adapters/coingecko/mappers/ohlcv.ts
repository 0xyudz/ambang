/**
 * Raw OHLCV rows to `Candle[]`.
 *
 * Three jobs, and each one exists because the API's shape is not the shape the
 * engine wants:
 *
 *   1. **Validate.** A row that violates `low <= open,close <= high` is not a
 *      candle; it is corrupt data. Silently dropping it would shorten the series
 *      and quietly change every downstream percentage.
 *   2. **Sort.** The API returns newest first. The engine needs oldest first, and
 *      assuming the order would make the series direction-dependent.
 *   3. **Deduplicate.** Paging with `before_timestamp` can repeat a boundary
 *      candle. Two rows for one timestamp would double-count that day's volume.
 *
 * ## Why the arithmetic is imported rather than restated
 *
 * The same question — "is this row a candle?" — is asked again when a committed
 * snapshot is read, because a file on disk can be edited and its hash recomputed.
 * Two copies of the answer would drift, and the drift would show up as a row the
 * builder accepts and the reader refuses, or worse, the reverse. So
 * `describeCandleArithmetic` is the single definition and this module supplies only
 * the *policy* on top of it: repair the order and the duplicates, because paging
 * explains both.
 *
 * That sharing also closed a gap here: the mapper checked price coherence and never
 * checked volume, so a negative volume passed the build path into a snapshot.
 */
import { describeCandleArithmetic } from "../../../core/validation/candles.js";
import type { Candle } from "../../../core/types/candle.js";
import type { RawOhlcvRow } from "../endpoints/ohlcv.js";

/**
 * Converts and validates. Throws a single error listing every bad row index, so
 * a caller sees all the problems at once instead of fixing them one at a time.
 */
export function mapCandles(rows: readonly RawOhlcvRow[]): readonly Candle[] {
  const failures: string[] = [];
  const valid: Candle[] = [];

  rows.forEach((row, index) => {
    const reason = describeRowProblem(row, index);
    if (reason !== null) {
      failures.push(reason);
      return;
    }
    valid.push(row as unknown as Candle);
  });

  if (failures.length > 0) {
    throw new Error(
      `mapCandles: ${failures.length} malformed row(s): ${failures.join("; ")}`,
    );
  }

  return dedupeByTimestamp(sortAscending(valid));
}

function describeRowProblem(row: RawOhlcvRow, index: number): string | null {
  if (!Array.isArray(row)) return `row ${index} is not an array`;
  if (row.length !== 6) return `row ${index} has ${row.length} values, expected 6`;

  const nonFinite = findNonFinitePosition(row);
  if (nonFinite !== null) {
    return `row ${index} value ${nonFinite} is not a finite number (${JSON.stringify(row[nonFinite])})`;
  }

  const arithmetic = describeCandleArithmetic(row as unknown as Candle);

  return arithmetic === null ? null : `row ${index} ${arithmetic}`;
}

function findNonFinitePosition(row: readonly number[]): number | null {
  for (let position = 0; position < 6; position += 1) {
    const value = row[position];
    if (typeof value !== "number" || !Number.isFinite(value)) return position;
  }
  return null;
}

function sortAscending(candles: readonly Candle[]): Candle[] {
  return [...candles].sort((left, right) => left[0] - right[0]);
}

/**
 * Keeps the **last** occurrence of each timestamp.
 *
 * Last rather than first because the series is sorted ascending and a repeated
 * boundary candle comes from the *later* page, which was fetched more recently
 * and is therefore the fresher row for that timestamp.
 */
function dedupeByTimestamp(candles: readonly Candle[]): Candle[] {
  const byTimestamp = new Map<number, Candle>();
  for (const candle of candles) byTimestamp.set(candle[0], candle);
  return [...byTimestamp.values()];
}
