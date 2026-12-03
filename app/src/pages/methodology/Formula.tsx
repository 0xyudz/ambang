/**
 * The CLMM figure: two curves and the gap between them.
 *
 * ## What this figure has to show, and what it must not imply
 *
 * The claim is structural, not decorative: a concentrated position's value is
 * **piecewise** — linear below the range, concave inside it, flat above it — while
 * simply holding the entry tokens is a straight line. The vertical gap between them
 * is impermanent loss, and it is zero only at the entry price.
 *
 * So the two bounds are drawn as visible rules, the entry price is marked, and both
 * curves carry a legend entry. Without the bounds the middle curve looks like a
 * generic parabola; with them, the three regions are legible.
 *
 * ## Why the figure is not interactive
 *
 * Every other chart in this product carries a guide because the reader is choosing a
 * value. This one is a definition: there is nothing to choose, and a hover affordance
 * would suggest there was. It is the only static chart on the site, and it is static
 * on purpose.
 *
 * ## Why the geometry lives in two other modules
 *
 * `curve-points.ts` computes the samples and `figure-scale.ts` the two scales, so the
 * drawing is arithmetic a test can call. A figure whose coordinates were computed
 * inside JSX could only be checked by reading markup back out.
 */
import { CHART_HEIGHT, CHART_WIDTH } from "../../components/charts/chart-geometry.js";
import { clmmFigure } from "./curve-points.js";
import { figureScales } from "./figure-scale.js";
import { PriceAxis, ValueAxis } from "./figure-axes.js";
import { Curves, EntryMark, RangeBounds } from "./figure-marks.js";

/**
 * The figure's own sample inputs.
 *
 * Chosen so the three regions are all visible at a glance: a −20%/+25% range on a
 * price span of 0.5× to 2× puts the bounds well inside the plot, so the flat region
 * above and the linear region below both have room. A narrower range would squeeze
 * the interesting part into a few pixels; a wider one would flatten the concave
 * section into the straight line it converges to.
 */
const FIGURE_INPUT = {
  entryPrice: 1,
  lowerRatio: 0.8,
  upperRatio: 1.25,
  sizeUsd: 1_000,
  steps: 121,
} as const;

export function Formula() {
  const figure = clmmFigure(FIGURE_INPUT);
  const scales = figureScales(figure);

  return (
    <figure className="formula">
      <figcaption className="formula__caption">
        Position value against price, for a range of −20% / +25% around an entry of $1.
        The straight line is the entry tokens simply held. The distance between the two
        lines is impermanent loss, and it is zero only at the entry price.
      </figcaption>
      <svg
        className="formula__chart"
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="img"
        aria-label="Concentrated position value and held value against price"
      >
        <ValueAxis figure={figure} scale={scales.y} />
        <PriceAxis figure={figure} scale={scales.x} />
        <RangeBounds figure={figure} scale={scales.x} />
        <Curves figure={figure} scales={scales} />
        <EntryMark figure={figure} scales={scales} />
      </svg>
      <Legend />
    </figure>
  );
}

/** Which line is which. Dash pattern plus text, never colour alone. */
function Legend() {
  return (
    <ul className="formula__legend">
      <li>
        <span className="formula__swatch formula__swatch--position" aria-hidden="true" />
        position value
      </li>
      <li>
        <span className="formula__swatch formula__swatch--hold" aria-hidden="true" />
        held value
      </li>
    </ul>
  );
}
