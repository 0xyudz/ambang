/**
 * Whether a paged daily series reached the window it was asked for.
 *
 * ## The defect this closes
 *
 * `fetchOhlcvRange` returns `reachedTarget: false` for four different reasons, and
 * `buildSnapshot` discarded the value entirely. A page ceiling therefore produced a
 * snapshot containing whatever rows had been fetched, and the only remaining check
 * was `MIN_CANDLES` — so a 90-day window truncated at 60 days became a valid
 * snapshot that looked exactly like a complete one. Every statistic downstream
 * (rolling, stability, the score) then described a shorter series than the receipt
 * claimed.
 *
 * ## Why `exhausted` is not a truncation
 *
 * A pool younger than the window has no earlier history to fetch. The API says so
 * with an empty page, and refusing that case would make every young pool
 * unrecordable even when it has a usable series. So the refusal is limited to the
 * two stops that mean "there may be more and we did not get it": the page ceiling
 * and a cursor that made no progress. A genuinely exhausted series still has to pass
 * `MIN_CANDLES`, which is the separate question of whether it is long enough to use.
 *
 * ## Why this is not applied to the hourly series
 *
 * The hourly window is capped at one page by `seriesSpecFor("hour")`, because the
 * API exposes no deeper hourly history. `page-ceiling` is the expected stop there,
 * not a defect; refusing it would make every snapshot fail. The hourly series is a
 * comparison input, and its absence is already represented truthfully.
 */
import type { OhlcvRangeResult } from "../adapters/coingecko/endpoints/ohlcv.js";

export function assertDailyRangeComplete(
  range: Pick<OhlcvRangeResult, "pages" | "stopReason">,
  poolAddress: string,
  targetDays: number,
): void {
  if (range.stopReason === "target-reached" || range.stopReason === "exhausted") return;

  throw new Error(
    `buildSnapshot: ${poolAddress} daily history is truncated: paging stopped ` +
      `(${range.stopReason}) after ${range.pages} page(s) without reaching the ` +
      `${targetDays}-day window. Refusing to freeze a series that may omit earlier candles.`,
  );
}
