/**
 * What makes a row a candle, and what makes a series a series.
 *
 * ## Why this exists twice, and why it is written once
 *
 * `adapters/coingecko/mappers/ohlcv.ts` validates rows as they arrive from the API.
 * That is a **build-time** guarantee, and it expires the moment the series is written
 * to disk: a committed snapshot is evidence, and evidence can be edited.
 *
 * `assertSnapshot` does not cover it. `canonicalHash` is computed over the file and
 * stored in the same file, so an editor can rewrite a candle, recompute the hash, and
 * produce a file that passes every existing check. The hash proves the file is
 * internally consistent; it cannot prove the rows are candles.
 *
 * So the arithmetic is defined here once and called from both places. The two callers
 * want *different policies* on top of it — the mapper repairs order and duplicates
 * because paging legitimately repeats a boundary row, while the reader must refuse
 * them because a committed file has no paging boundary to explain them — and they
 * share this definition so the policies cannot drift apart.
 *
 * ## Why findings rather than an exception
 *
 * `parseSnapshot` turns a finding into an exception, because a file it cannot trust
 * is not a file it can return. A screen that wanted to show "this file has 3 bad
 * rows" would want the list instead. Returning findings lets both exist; throwing
 * would force the first caller to parse a message string.
 *
 * ## What is deliberately *not* checked here
 *
 * **Contiguity.** The committed corpus has real holes — the PancakeSwap snapshot has
 * gaps of one, two and three days, and `detect-interval.ts` is built around that
 * fact. A rule requiring every interval to be present would refuse the data it
 * exists to protect. Missing intervals are therefore a recorded question about a
 * freshness policy, not a candle defect.
 *
 * **Interval width.** The committed hourly series contains gaps from one hour to
 * almost three days, so "every hourly row must be one hour after the last" would
 * also refuse real data.
 */
import type { Candle } from "../types/candle.js";
import { isStrictInstant } from "../time/strict-instant.js";

/** One unusable row, or one unusable file. `index` is `-1` for a whole-file finding. */
export type CandleProblem = {
  /** Zero-based row position, so a reader can open the file and count. */
  readonly index: number;
  /** One sentence naming the row and the defect. */
  readonly problem: string;
};

/** What a series needs to be checked against beyond its own rows. */
export type CandleCheckOptions = {
  /**
   * The snapshot's `fetchedAt`, when the series is a **daily** one.
   *
   * Supplying it turns on the "day in progress" check. It is opt-in because the
   * hourly series legitimately contains rows from the current day: an hourly row is
   * a finished hour whatever day it falls in, so applying this rule to hourly data
   * would throw away up to 24 usable hours.
   */
  readonly fetchedAt?: string | undefined;
};

const VALUES_PER_CANDLE = 6;
const SECONDS_PER_DAY = 86_400;

/**
 * Whether one row's prices and volume are coherent, as a sentence or `null`.
 *
 * Deliberately per-row and order-free, so the mapper can call it while it is still
 * sorting. If ordering lived here the mapper would have to sort before validating,
 * which would repair a corrupt order before anyone saw it.
 *
 * The return value is a **fragment** (`has high 8 below low 9`) rather than a whole
 * sentence, because both callers prefix it with their own row reference. The wording
 * is the wording the mapper has always used, so sharing it changed no message.
 */
export function describeCandleArithmetic(row: readonly number[]): string | null {
  const open = row[1]!;
  const high = row[2]!;
  const low = row[3]!;
  const close = row[4]!;
  const volumeUsd = row[5]!;

  if (high < low) return `has high ${high} below low ${low}`;
  if (high < Math.max(open, close)) {
    return `has high ${high} below open/close (${open}/${close})`;
  }
  if (low > Math.min(open, close)) {
    return `has low ${low} above open/close (${open}/${close})`;
  }

  // Volume is a magnitude. A negative one makes that day's fee revenue negative,
  // which renders as a pool that pays a reader to trade against themselves. The
  // mapper did not check this before, so a negative volume could reach a snapshot.
  if (volumeUsd < 0) return `has volume ${volumeUsd}, which is negative`;

  return null;
}

/**
 * Every way a series fails to be a series of candles.
 *
 * Returns all findings rather than the first, so one read reports every bad row. The
 * ordering and open-day checks need the previous row, which is why the series is
 * walked once here rather than mapped row by row.
 */
export function describeCandleProblems(
  candles: readonly unknown[],
  options: CandleCheckOptions = {},
): readonly CandleProblem[] {
  const problems: CandleProblem[] = [];
  const dayStart = openDayBoundary(options.fetchedAt, problems);
  let previousTs: number | null = null;

  candles.forEach((row, index) => {
    const finding = describeRow(row, index, previousTs, dayStart);
    if (finding !== null) problems.push(finding);
    // Only a row with a usable timestamp may become the previous row: otherwise a
    // malformed row would make the next good row look out of order.
    if (Array.isArray(row) && typeof row[0] === "number" && Number.isFinite(row[0])) {
      previousTs = row[0];
    }
  });

  return problems;
}

/** Shape, then arithmetic, then position. In that order, so a message names one thing. */
function describeRow(
  row: unknown,
  index: number,
  previousTs: number | null,
  dayStart: number | null,
): CandleProblem | null {
  const shape = describeShapeProblem(row, index);
  if (shape !== null) return { index, problem: shape };

  const candle = row as Candle;
  const arithmetic = describeCandleArithmetic(candle);
  if (arithmetic !== null) return { index, problem: `row ${index} ${arithmetic}` };

  return describeSequenceProblem(candle[0], index, previousTs, dayStart);
}

function describeShapeProblem(row: unknown, index: number): string | null {
  if (!Array.isArray(row)) return `row ${index} is not an array`;

  if (row.length !== VALUES_PER_CANDLE) {
    return `row ${index} has ${row.length} values, expected ${VALUES_PER_CANDLE}`;
  }

  const position = findNonFinitePosition(row);
  if (position !== null) {
    return `row ${index} value ${position} is not a finite number (${JSON.stringify(row[position])})`;
  }

  return null;
}

function findNonFinitePosition(row: readonly unknown[]): number | null {
  for (let position = 0; position < VALUES_PER_CANDLE; position += 1) {
    const value = row[position];
    if (typeof value !== "number" || !Number.isFinite(value)) return position;
  }

  return null;
}

/**
 * Duplicates, backwards timestamps, and the day that is still accumulating.
 *
 * A duplicate is separated from an out-of-order timestamp on purpose: they are
 * different defects with different consequences. A duplicate double-counts one day's
 * volume; a backwards row swaps the engine's entry and spot prices, which flips the
 * sign of impermanent loss with no error anywhere.
 */
function describeSequenceProblem(
  timestamp: number,
  index: number,
  previousTs: number | null,
  dayStart: number | null,
): CandleProblem | null {
  if (previousTs !== null && timestamp === previousTs) {
    return {
      index,
      problem: `row ${index} has a duplicate timestamp (${timestamp}), already used by the previous row`,
    };
  }

  if (previousTs !== null && timestamp < previousTs) {
    return {
      index,
      problem:
        `row ${index} timestamp ${timestamp} is out of order; ` +
        `the previous row is ${previousTs}`,
    };
  }

  if (dayStart !== null && timestamp >= dayStart) {
    return {
      index,
      problem:
        `row ${index} is dated ${isoDay(timestamp)}, which is the day in progress at ` +
        "fetch time, so its volume is still accumulating",
    };
  }

  return null;
}

/**
 * Midnight UTC of the day `fetchedAt` falls in, or `null` when it was not supplied.
 *
 * An unparseable instant is a finding rather than a skip. Fail closed: a file whose
 * `fetchedAt` cannot be read cannot be *shown* to contain no partial day, and
 * silently passing it would make the rule disappear for exactly the files most
 * likely to have been hand-edited.
 *
 * `isStrictInstant` is used rather than `Date.parse` because `Date.parse` accepts
 * `2026-02-30` and returns March 2 — which would move the boundary and let a partial
 * day through.
 */
function openDayBoundary(fetchedAt: string | undefined, problems: CandleProblem[]): number | null {
  if (fetchedAt === undefined) return null;

  if (!isStrictInstant(fetchedAt)) {
    problems.push({
      index: -1,
      problem:
        `the snapshot's fetchedAt ${JSON.stringify(fetchedAt)} is not a parseable instant, ` +
        "so the day in progress cannot be excluded",
    });
    return null;
  }

  return Math.floor(Date.parse(fetchedAt) / 1000 / SECONDS_PER_DAY) * SECONDS_PER_DAY;
}

/** Unix seconds as `YYYY-MM-DD`, for a sentence a reader can act on. */
function isoDay(timestamp: number): string {
  return new Date(timestamp * 1000).toISOString().slice(0, 10);
}
