/**
 * Cuts a daily window and an hourly series to the *same position*.
 *
 * ## The problem this solves, measured
 *
 * `simulate` centres its bounds on `candles[0].close`. So two runs over two
 * different series are comparable only if they start at the same price. The
 * obvious way to build a Resolution Gap — a 30-candle daily window versus a
 * 720-candle hourly window — does not do that: the hourly window begins at a
 * different hour, the entry prices differ by up to **4.96%** on the committed
 * snapshots, and the two runs hold two different ranges. The difference between
 * them is then mostly the difference between two positions, and reporting it as
 * "the daily series was wrong" would be false.
 *
 * ## The alignment that does work
 *
 * A candle's timestamp labels the **start** of its bucket (`core/types/candle.ts`),
 * so the daily candle at `T` closes at `T + 86_400`, and the hourly candle at
 * `T + 82_800` closes at that same instant. Measured on all three 2026-12-04
 * snapshots, those two closes are **exactly equal as floats**, not merely close.
 *
 * The position is opened at the daily window's first close, so the hourly arm
 * starts at the hourly candle that closes then and runs to the hourly candle that
 * closes when the daily window ends. Both arms therefore:
 *
 *   - open at the same instant, at the same price, so `computeBounds` returns the
 *     same `Bounds` for both;
 *   - close at the same instant, so both cover the same wall-clock window.
 *
 * The hourly arm is 23 hours shorter than the daily one, because the position did
 * not exist during the first day of the daily window. That is a property of the
 * question, not a defect, and the screen states the window it compared.
 *
 * ## Why the close equality is exact and not a tolerance
 *
 * The two closes come from the same trades. A tolerance would let a misaligned
 * window through as if it were aligned, which is precisely the confound this
 * module exists to remove — and it would do so silently, since a tolerance that
 * accepts a 4.96% difference would accept almost anything.
 */
import { candleSeconds } from "../interval.js";
import type { Candle } from "../../types/candle.js";
import type { ResolutionUnavailable } from "../../types/resolution-gap.js";

/** A window whose two arms are the same position. */
export type AlignedWindow = {
  readonly entryPrice: number;
  /** Unix seconds when the position was opened: the shared first close. */
  readonly openedAt: number;
  /** Unix seconds when the window ends, shared by both arms. */
  readonly endsAt: number;
  /** The daily candles, unchanged: they are the window's own definition. */
  readonly daily: readonly Candle[];
  /** The hourly candles covering the same span, starting at the same close. */
  readonly hourly: readonly Candle[];
};

export type AlignmentResult =
  | { readonly kind: "aligned"; readonly window: AlignedWindow }
  | { readonly kind: "unavailable"; readonly reason: ResolutionUnavailable };

/**
 * The fewest hourly closes worth calling a measurement.
 *
 * One day. Below that the hourly arm is a handful of points against a range
 * chosen from a single price, and the "gap" would be noise dressed as a finding.
 */
const MIN_HOURLY_CLOSES = 24;

/**
 * Aligns `daily` with `hourly`, or explains why it cannot.
 *
 * `daily` is taken as the window — the caller slices it, because how many candles
 * to look back is a product decision and this module only knows about alignment.
 * `hourly` is the whole recorded series, because the slice that matters is decided
 * here from the daily window's own timestamps.
 */
export function alignWindow(
  daily: readonly Candle[],
  hourly: readonly Candle[] | undefined,
): AlignmentResult {
  if (hourly === undefined || hourly.length === 0) {
    return unavailable("no-hourly-series");
  }
  if (daily.length < 2) return unavailable("window-too-short");

  const first = daily[0]!;
  const last = daily[daily.length - 1]!;
  const entryPrice = first[4];

  // The hourly candle that closes at the same instant as the daily window's first
  // close. A daily bucket is a whole day, so its close is one hour before the next
  // day's first hourly bucket.
  const firstHourTs = first[0] + candleSeconds("day") - candleSeconds("hour");
  const endsAt = last[0] + candleSeconds("day");
  const aligned = hourly.filter((candle) => candle[0] >= firstHourTs && candle[0] < endsAt);

  if (aligned.length === 0) return unavailable("hourly-starts-after-entry");
  if (aligned[0]![4] !== entryPrice) return unavailable("entry-price-disagrees");
  if (!coversEnd(aligned, endsAt)) return unavailable("hourly-ends-before-window");
  if (aligned.length < MIN_HOURLY_CLOSES) return unavailable("window-too-short");

  return {
    kind: "aligned",
    window: { entryPrice, openedAt: firstHourTs, endsAt, daily, hourly: aligned },
  };
}

/**
 * Whether the hourly arm reaches the window's end.
 *
 * The last hourly close is one candle after its label, so the arm covers the
 * window only if that instant is at or past `endsAt`. A series that stops early
 * measures a shorter window, and comparing it to the daily arm would credit the
 * hourly resolution with a difference that is really missing data.
 */
function coversEnd(aligned: readonly Candle[], endsAt: number): boolean {
  const lastClose = aligned[aligned.length - 1]![0] + candleSeconds("hour");
  return lastClose >= endsAt;
}

function unavailable(reason: ResolutionUnavailable): AlignmentResult {
  return { kind: "unavailable", reason };
}
