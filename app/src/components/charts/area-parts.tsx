/**
 * The time axis, the gradient and the legend an area chart draws around its series.
 *
 * ## Why these are apart from `AreaChart`
 *
 * They are the pieces that have nothing to do with the data: an axis labelled from the caller's
 * own ticks, a two-stop gradient, and a legend that appears only when there is more than one
 * line. Keeping them beside the component pushed it past the function-size budget, and the
 * budget is right — the component's own job is "place the series", which is one screenful.
 */
import { PLOT, xScaleOf } from "./chart-geometry.js";
import type { NumericRange } from "../../../../core/format/chart-scale.js";
import type { AreaSeries } from "./area-geometry.js";

/** One named position on the axis. */
export type AxisTick = { readonly value: number; readonly label: string };

/**
 * The time axis: the caller's own ticks, plus the axis name.
 *
 * The first and last labels anchor to the inside of the frame. A middle-anchored label at the
 * very edge of a plot is always half outside it — measured on the price chart, where the last
 * label was cut in half by the SVG's own edge.
 */
export function XAxis({
  ticks,
  domain,
  label,
}: {
  readonly ticks: readonly AxisTick[];
  readonly domain: NumericRange;
  readonly label: string;
}) {
  const scale = xScaleOf(domain);

  return (
    <g className="axis axis--bottom">
      {ticks.map((tick, index) => (
        <Tick key={tick.value} tick={tick} scale={scale} anchor={anchorFor(index, ticks.length)} />
      ))}
      <text className="axis__label" x={PLOT.right} y={PLOT.bottom + 42} textAnchor="end">
        {label}
      </text>
    </g>
  );
}

/** One tick: its grid line, its mark and its label. */
function Tick({
  tick,
  scale,
  anchor,
}: {
  readonly tick: AxisTick;
  readonly scale: { at: (value: number) => number };
  readonly anchor: "start" | "middle" | "end";
}) {
  const x = scale.at(tick.value);

  return (
    <g className="axis__tick">
      <line className="axis__grid" x1={x} y1={PLOT.top} x2={x} y2={PLOT.bottom} />
      <line className="axis__mark" x1={x} y1={PLOT.bottom} x2={x} y2={PLOT.bottom + 4} />
      <text className="axis__text" x={x} y={PLOT.bottom + 18} textAnchor={anchor}>
        {tick.label}
      </text>
    </g>
  );
}

function anchorFor(index: number, count: number): "start" | "middle" | "end" {
  if (index === 0) return "start";
  if (index === count - 1) return "end";
  return "middle";
}

/** The wash under the line: one hue at the top, nothing at the baseline. */
export function Gradient({ id }: { readonly id: string }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop className="chart__area-stop--top" offset="0%" />
        <stop className="chart__area-stop--bottom" offset="100%" />
      </linearGradient>
    </defs>
  );
}

/**
 * The legend, printed only when there is more than one series.
 *
 * A one-series chart whose caption already names the series does not need a key: a swatch
 * beside the only line on the plot says nothing the reader cannot see.
 */
export function Legend({ series }: { readonly series: readonly AreaSeries[] }) {
  if (series.length < 2) return null;

  return (
    <ul className="chart__legend">
      {series.map((entry) => (
        <li key={entry.key} className="chart__legend-item">
          <span
            className={`chart__swatch chart__swatch--${String(entry.tone)}`}
            aria-hidden="true"
          />
          {entry.label}
        </li>
      ))}
    </ul>
  );
}
