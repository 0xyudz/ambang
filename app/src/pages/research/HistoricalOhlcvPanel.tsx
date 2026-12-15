/**
 * Historical OHLCV display — observed price series.
 *
 * Shows the hourly candles the bridge returned, with derived statistics (average, range,
 * volatility) computed only from present candles. Derived numbers are labelled as derived.
 *
 * ## Why the derived statistics state their basis
 *
 * `Return volatility (derived)` is a standard deviation of one-hour returns, and a return can
 * only be formed between two candles that are exactly one hour apart. Across a gap the change
 * spans the whole gap. So the volatility is computed from the pairs that qualify, and the
 * figure carries how many returns it used — a volatility of `0.00%` over two returns and the
 * same figure over forty are different findings, and the number alone cannot tell them apart.
 *
 * ## Why a volatility with no basis is a sentence and not `0.00%`
 *
 * A single candle produces no return at all. Printing `0.00%` would be a claim that the price
 * did not move, when the truth is that it was never measured. The row prints the reason
 * instead, and the absence is the finding.
 *
 * ## Why the table lives in `OhlcvTable.tsx`
 *
 * The panel is statistics plus a table; the table is the part with the gap rows and the column
 * semantics, and it is the part a test renders on its own. Split, neither file is over the
 * architecture size limit, and the gap rule has one home.
 */
import { useMemo } from "react";
import type { Candle } from "../../../../core/types/candle.js";
import { candleStats } from "./candle-observations.js";
import { OhlcvTable } from "./OhlcvTable.js";
import { PriceChart } from "./PriceChart.js";
import type { CandleStats } from "./candle-observations.js";

/** A price at six significant figures. */
function price(value: number): string {
  return `$${value.toPrecision(6)}`;
}

export function HistoricalOhlcvPanel({
  ohlcv,
  reason,
}: {
  readonly ohlcv: readonly Candle[] | null;
  readonly reason: string | null;
}) {
  const stats = useMemo(() => (ohlcv === null ? null : candleStats(ohlcv)), [ohlcv]);

  if (ohlcv === null || stats === null) {
    return (
      <section className="research-panel">
        <h2 className="research-panel__title">Price history (OHLCV)</h2>
        <p className="ui-hint">{reason ?? "No OHLCV candles were returned for this range."}</p>
      </section>
    );
  }

  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Price history (OHLCV)</h2>
      <PriceChart candles={ohlcv} summary={chartSummary(stats)} />
      <OhlcvStats stats={stats} />
      <GapSummary stats={stats} />
      <OhlcvTable candles={ohlcv} stats={stats} />
    </section>
  );
}

/**
 * What the chart shows, in a sentence, for a reader who cannot see it.
 *
 * It carries the count and the two ends, which are the three facts the line's shape states:
 * how many hours are drawn, and the band they span. The gap count is deliberately *not* here —
 * `GapSummary` states it directly above the table, and repeating it in the caption would make
 * the same figure appear twice in two different wordings.
 */
function chartSummary(stats: CandleStats): string {
  return (
    `Close price for ${String(stats.count)} observed hour${stats.count === 1 ? "" : "s"}, ` +
    `from ${price(stats.minClose)} to ${price(stats.maxClose)}. ` +
    "Each unbroken stretch is drawn as its own line, so a stretch with no observation has no " +
    "line through it."
  );
}

/** The statistics, each labelled observed or derived, with its basis. */
function OhlcvStats({ stats }: { readonly stats: CandleStats }) {
  return (
    <div className="research-stats">
      <div className="research-stat">
        <span className="research-stat__label">Candles (observed)</span>
        <span className="research-stat__value">{stats.count}</span>
      </div>
      <div className="research-stat">
        <span className="research-stat__label">Average close (derived)</span>
        <span className="research-stat__value">{price(stats.avgClose)}</span>
      </div>
      <div className="research-stat">
        <span className="research-stat__label">Low / high close (observed)</span>
        <span className="research-stat__value">
          {price(stats.minClose)} – {price(stats.maxClose)}
        </span>
      </div>
      <VolatilityStat volatility={stats.volatility} returnsUsed={stats.returnsUsed} />
    </div>
  );
}

/**
 * The volatility figure, or the sentence explaining why there is none.
 *
 * The basis is inside the same value span rather than a separate row, so the figure and the
 * number of returns behind it cannot be separated by a reflow.
 */
function VolatilityStat({
  volatility,
  returnsUsed,
}: {
  readonly volatility: number | null;
  readonly returnsUsed: number;
}) {
  if (volatility === null) {
    return (
      <div className="research-stat">
        <span className="research-stat__label">Return volatility (derived)</span>
        <span className="research-stat__value">
          Not computed — a return needs two candles exactly one hour apart.
        </span>
      </div>
    );
  }

  return (
    <div className="research-stat">
      <span className="research-stat__label">Return volatility (derived)</span>
      <span className="research-stat__value">
        {(volatility * 100).toFixed(2)}%{" "}
        <span className="research-stat__basis">
          over {returnsUsed} one-hour return{returnsUsed === 1 ? "" : "s"}
        </span>
      </span>
    </div>
  );
}

/**
 * The gaps as a sentence, so the count in the caption is explained before the table.
 *
 * The last sentence is the one that matters: a missing hour is shown as a gap, never as zero,
 * and nothing is interpolated across it. Stating the rule where the gap count is stated means
 * a reader who never scrolls to a gap row still learns what the count means.
 */
function GapSummary({ stats }: { readonly stats: CandleStats }) {
  if (stats.missingHours === 0) return null;

  const plural = stats.missingHours === 1 ? "" : "s";
  const verb = stats.missingHours === 1 ? "carries" : "carry";
  const gapCount = stats.gaps.length;

  return (
    <p className="ui-hint ui-hint--warning">
      {stats.missingHours} hour{plural} in this window {verb} no observation, across {gapCount}{" "}
      gap{gapCount === 1 ? "" : "s"}. Missing hours are shown as gaps, never as zero, and no
      value is interpolated across them.
    </p>
  );
}
