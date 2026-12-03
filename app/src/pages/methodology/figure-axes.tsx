/**
 * The axes of the CLMM figure.
 *
 * ## Why the two axes are separate components
 *
 * They draw different things: the value axis needs grid lines behind the data, the
 * price axis needs only tick marks. Folding them into one component would mean a
 * branch per element, and the branch is what makes an axis read as six independent
 * decisions when there are really two.
 *
 * ## Why the labels are `<text>` and not `<title>`
 *
 * A `<title>` is a tooltip. The product rule is that a number the reader needs is
 * visible, and an axis label behind a hover is a number the reader cannot compare
 * against the line.
 */
import { niceTicks } from "../../../../core/format/chart-scale.js";
import { geometricTicks } from "../../../../core/format/log-scale.js";
import { formatUsdCompact, formatUsdPrice } from "../../../../core/format/usd.js";
import { PLOT } from "../../components/charts/chart-geometry.js";
import type { ClmmFigure } from "./curve-points.js";
import type { Scale } from "./figure-scale.js";

const VALUE_TICKS = 4;
const PRICE_TICKS = 4;

/** The value axis: grid lines and labels down the left edge. */
export function ValueAxis({ figure, scale }: { readonly figure: ClmmFigure; readonly scale: Scale }) {
  return (
    <g className="axis">
      {niceTicks(figure.valueMin, figure.valueMax, VALUE_TICKS).map((tick) => (
        <g key={tick} className="axis__tick">
          <line
            className="axis__grid"
            x1={PLOT.left}
            y1={scale.at(tick)}
            x2={PLOT.right}
            y2={scale.at(tick)}
          />
          <text className="axis__text" x={PLOT.left - 10} y={scale.at(tick) + 4} textAnchor="end">
            {formatUsdCompact(tick)}
          </text>
        </g>
      ))}
      <text className="axis__label" x={PLOT.left} y={PLOT.top - 26} textAnchor="start">
        position value
      </text>
    </g>
  );
}

/** The price axis: geometric tick marks and labels along the bottom. */
export function PriceAxis({ figure, scale }: { readonly figure: ClmmFigure; readonly scale: Scale }) {
  return (
    <g className="axis">
      {geometricTicks(figure.priceMin, figure.priceMax, PRICE_TICKS).map((tick) => (
        <g key={tick} className="axis__tick">
          <line
            className="axis__mark"
            x1={scale.at(tick)}
            y1={PLOT.bottom}
            x2={scale.at(tick)}
            y2={PLOT.bottom + 4}
          />
          <text className="axis__text" x={scale.at(tick)} y={PLOT.bottom + 18} textAnchor="middle">
            {formatUsdPrice(tick)}
          </text>
        </g>
      ))}
      <text className="axis__label" x={PLOT.right} y={PLOT.bottom + 42} textAnchor="end">
        price
      </text>
    </g>
  );
}
