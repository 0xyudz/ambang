/**
 * The result's performance chart, in the card the mockup gives it.
 *
 * ## Why the headline figures sit inside this card
 *
 * The mockup's Performance Overview card opens with three figures — expected yield, volume,
 * current price — above the chart, and the three are the same three the chart is drawn from.
 * That pairing is the point: a reader sees the number, then the shape that produced it, in one
 * object. Splitting them into a card of figures and a card of chart would make the reader
 * scroll between a claim and its evidence.
 *
 * Here the three are fee, IL and net — the terms the two series accumulate — plus the HODL
 * comparison, which is what makes the net mean something. They arrive as `Kpi[]` from
 * `moneyKpis`, so this card cannot print a figure the figure panel below does not also print,
 * or a different rounding of it.
 *
 * ## Why the card renders in both states
 *
 * A card that vanished when the series was too short would read as "the position did nothing",
 * and the reader would have no way to tell an unmeasured chart from a flat one. So the slot keeps
 * its heading and its size, and the body is either the drawing or the sentence that says why
 * there is no drawing. The same holds when the figures are withheld: the chart is drawn from the
 * engine's rows and does not depend on the assumption lines, so it stays.
 *
 * ## Why the disclosure sits under the chart and not in it
 *
 * The two series are *cumulative*, and a reader who took them for daily values would read the
 * crossing point as "fees beat losses on that day" rather than "the running totals met". The
 * chart's caption states the accumulation; the disclosure states the one thing the picture cannot
 * show: the fee line is the mid of a band whose edges are assumptions about pool depth.
 */
import { AreaChart } from "../../components/charts/AreaChart.js";
import { Icon } from "../../components/Icon.js";
import { formatUsd } from "../../../../core/format/usd.js";
import { HeadlineStats } from "./HeadlineStats.js";
import { performanceChart } from "./result-chart.js";
import type { Kpi } from "../../components/Kpi.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";

export function PerformanceCard({
  output,
  kpis,
}: {
  readonly output: SimulateOutput;
  /** The money figures, or `null` when the assumption lines could not be built. */
  readonly kpis: readonly Kpi[] | null;
}) {
  const chart = performanceChart(output);

  return (
    <section className="ui-card" aria-labelledby="performance-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="performance-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          What the position earned and lost
        </h2>
      </div>

      {/*
        The figures, where the mockup puts them. They render only when the assumption lines
        exist, because a headline figure without its assumption is the one thing this product
        will not print — the withheld sentence below the chart says so instead.
      */}
      {kpis === null ? null : <HeadlineStats items={kpis} />}

      {chart === null ? <TooShort output={output} /> : <AreaChart {...chart} />}

      <p className="ui-hint ui-hint--muted">
        {`The fee line is the mid of a ${formatUsd(output.summary.fee.low)} – ` +
          `${formatUsd(output.summary.fee.high)} band. Its edges are three assumptions about how ` +
          "deep the pool was, and the pool's depth was measured once and held constant."}
      </p>
    </section>
  );
}

/** One candle is not a trend, and the card says so rather than drawing an axis. */
function TooShort({ output }: { readonly output: SimulateOutput }) {
  const count = output.series.length;

  return (
    <p className="ui-hint ui-hint--muted">
      {`This window holds ${String(count)} candle${count === 1 ? "" : "s"}, and a line needs at ` +
        "least two points to have a direction. The figures above are measured from that one " +
        "close; there is no series to draw."}
    </p>
  );
}
