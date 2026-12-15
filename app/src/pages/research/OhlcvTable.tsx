/**
 * The OHLCV table, and the rows a missing hour produces.
 *
 * ## Why a gap is a row of its own
 *
 * The bridge does not promise a row for every hour in the window. An hour with no trades can
 * come back with no candle at all, so a table that lists only what it received shows a series
 * that is silently shorter than the range it claims to cover. A reader scrolling that table
 * sees two consecutive hours that are actually four hours apart and reads a price move across
 * one hour.
 *
 * So a missing stretch is rendered as an explicit gap row: dashed, labelled `No observation`,
 * and stating how many hours it covers. It is **not** a zero row and it is **not**
 * interpolated. `useHistoricalMarketData.ts` promises that no interval is fabricated, and a
 * synthesised candle would be exactly that. A zero would be worse: it would be a price the
 * market never printed.
 *
 * ## Why the table has a `<caption>` and `scope` on every header
 *
 * §4.10 and F-5 require both on every table. The scroll container gives the region an
 * accessible name, but the table itself still needs a caption: a reader who navigates by table
 * (rather than by region) is told what they landed in. The caption carries the same summary as
 * the region's name, so the two never disagree.
 */
import { Fragment } from "react";
import type { Candle } from "../../../../core/types/candle.js";
import { ScrollableTable } from "../../components/ScrollableTable.js";
import type { CandleGap, CandleStats } from "./candle-observations.js";

/** A bucket's start, as `YYYY-MM-DD HH:mm` in UTC. */
function formatTs(ts: number): string {
  return new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16);
}

/** A price at six significant figures, or a dash when it is not a number. */
function price(value: number): string {
  return Number.isFinite(value) ? `$${value.toPrecision(6)}` : "—";
}

/** A USD volume, grouped, no cents. */
function volume(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

/** The caption, which states both what is present and what is missing. */
function captionFor(stats: CandleStats): string {
  const missing = `${String(stats.missingHours)} hour${stats.missingHours === 1 ? "" : "s"}`;
  return `Observed hourly candles — ${String(stats.count)} present, ${missing} with no observation`;
}

export function OhlcvTable({
  candles,
  stats,
}: {
  readonly candles: readonly Candle[];
  readonly stats: CandleStats;
}) {
  return (
    <ScrollableTable label="Observed hourly candles" className="research-table-container">
      <table className="research-table">
        <caption>{captionFor(stats)}</caption>
        <thead>
          <tr>
            <th scope="col">Time (UTC)</th>
            <th scope="col">Open</th>
            <th scope="col">High</th>
            <th scope="col">Low</th>
            <th scope="col">Close</th>
            <th scope="col">Volume (USD)</th>
          </tr>
        </thead>
        <tbody>
          <CandleRows candles={candles} gaps={stats.gaps} />
        </tbody>
      </table>
    </ScrollableTable>
  );
}

/**
 * The body rows: each candle, with a gap row inserted where hours are missing.
 *
 * A `Map` from the last observed hour to its gap keeps the lookup constant, so a 48-hour
 * response does not scan the gap list once per row.
 */
function CandleRows({
  candles,
  gaps,
}: {
  readonly candles: readonly Candle[];
  readonly gaps: readonly CandleGap[];
}) {
  const gapAfter = new Map(gaps.map((gap) => [gap.afterTs, gap]));

  return (
    <>
      {candles.map((candle) => (
        <Fragment key={candle[0]}>
          <CandleRow candle={candle} />
          <GapAfter gap={gapAfter.get(candle[0])} />
        </Fragment>
      ))}
    </>
  );
}

function CandleRow({ candle }: { readonly candle: Candle }) {
  const [ts, open, high, low, close, volumeUsd] = candle;

  return (
    <tr>
      <td className="research-table__cell--monospace">{formatTs(ts)}</td>
      <td>{price(open)}</td>
      <td>{price(high)}</td>
      <td>{price(low)}</td>
      <td>{price(close)}</td>
      <td>{volume(volumeUsd)}</td>
    </tr>
  );
}

/** The gap following a candle, when there is one. */
function GapAfter({ gap }: { readonly gap: CandleGap | undefined }) {
  if (gap === undefined) return null;
  return <GapRow gap={gap} />;
}

/**
 * One missing stretch, stated as the absence it is.
 *
 * `colSpan` is the table's six columns, so the row is one cell that spans them all rather than
 * six empty ones. Empty cells would each read as a value the source did not report; a single
 * spanning sentence reads as the finding it is.
 */
function GapRow({ gap }: { readonly gap: CandleGap }) {
  return (
    <tr className="research-table__row--gap">
      <td colSpan={6}>
        <strong>No observation</strong> — {gap.missingHours} hour
        {gap.missingHours === 1 ? "" : "s"} between {formatTs(gap.afterTs)} and{" "}
        {formatTs(gap.beforeTs)}. Not zero, and not interpolated.
      </td>
    </tr>
  );
}
