/**
 * The two axes, as one element.
 *
 * ## Why both axes are drawn together
 *
 * A chart with a value axis and no width axis is a chart a reader cannot place a
 * point on. Drawing them in one component means the pair cannot be half-added: the
 * call site either passes both labels or neither.
 *
 * ## Why the tick counts differ
 *
 * Five value ticks fit a `$1,200` label; six width ticks fit `±10%`. The counts are
 * chosen here rather than at each call site because they are a property of the label
 * widths in this product, not of the data being drawn.
 */
import { Axis } from "./Axis.js";
import type { Scale } from "../../../../core/format/chart-scale.js";

export function ChartAxes({
  xScale,
  yScale,
  formatX,
  formatY,
  xAxisLabel,
  yAxisLabel,
}: {
  readonly xScale: Scale;
  readonly yScale: Scale;
  readonly formatX: (value: number) => string;
  readonly formatY: (value: number) => string;
  readonly xAxisLabel: string;
  readonly yAxisLabel: string;
}) {
  return (
    <>
      <Axis
        scale={yScale}
        targetTicks={5}
        format={formatY}
        side="left"
        label={yAxisLabel}
        showGrid
      />
      <Axis
        scale={xScale}
        targetTicks={6}
        format={formatX}
        side="bottom"
        label={xAxisLabel}
        showGrid={false}
      />
    </>
  );
}
