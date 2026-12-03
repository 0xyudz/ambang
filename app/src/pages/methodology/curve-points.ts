/**
 * The two curves the CLMM figure draws, as arithmetic.
 *
 * ## Why this is not inside the SVG component
 *
 * The figure's whole claim is "the gap between these two lines is impermanent
 * loss". If the sample points were computed inside JSX, the only way to check that
 * claim would be to render the component and read numbers out of the markup. As a
 * function it can be compared against `concentratedIl` directly, which is exactly
 * what `tests/unit/app/methodology/curve-points.test.ts` does.
 *
 * ## What the two curves are
 *
 * `positionUsd` is what the concentrated position is worth at a given price:
 * linear below the range (all base token), concave inside it, flat above it (all
 * quote token). That three-part shape is why the figure exists — a reader who has
 * only seen the constant-product formula has not seen it.
 *
 * `holdUsd` is the entry composition simply held: the same tokens the position
 * started with, valued at the same price. It is a straight line, because a fixed
 * amount of base and quote grows linearly with price. The vertical distance
 * between the two lines is the loss, and it is zero only at the entry price.
 *
 * Both curves are computed by the engine's own functions, not by a copy of their
 * algebra. A figure that drew a different curve from the one the engine uses would
 * be the most convincing wrong thing on the site.
 */
import { holdValueAt, positionValueAt } from "../../../../core/engine/il/concentrated.js";
import type { RangePosition } from "../../../../core/engine/il/concentrated.js";

export type CurveSample = {
  readonly price: number;
  readonly positionUsd: number;
  readonly holdUsd: number;
};

export type ClmmFigure = {
  readonly samples: readonly CurveSample[];
  readonly entryPrice: number;
  readonly lower: number;
  readonly upper: number;
  readonly priceMin: number;
  readonly priceMax: number;
  readonly valueMin: number;
  readonly valueMax: number;
  /** The deposit, which is also the position's value at the entry price. */
  readonly sizeUsd: number;
};

export type FigureOptions = {
  readonly entryPrice: number;
  /** Lower bound as a fraction of the entry price: `0.8` is 20% below. */
  readonly lowerRatio: number;
  /** Upper bound as a fraction of the entry price: `1.25` is 25% above. */
  readonly upperRatio: number;
  readonly sizeUsd: number;
  /** How many points to sample across the price span. At least 2. */
  readonly steps: number;
};

/** How far either side of the entry price the figure draws, as a ratio. */
export const FIGURE_SPAN = 2;

/**
 * Samples both curves from `entry / FIGURE_SPAN` to `entry * FIGURE_SPAN`.
 *
 * Prices are spaced geometrically, not linearly, because impermanent loss is a
 * function of the price **ratio**: a 2× move and a 0.5× move lose the same amount.
 * Even spacing in price would spend half the plot on the upside and compress the
 * downside into a corner, hiding the symmetry the formula is built on.
 *
 * The vertical padding is a tenth of the observed span. A curve that touched the
 * top or bottom edge of the plot would look clipped, and a clipped curve reads as
 * a data error rather than as a tight axis.
 */
export function clmmFigure(options: FigureOptions): ClmmFigure {
  assertOptions(options);

  const range: RangePosition = {
    lower: options.entryPrice * options.lowerRatio,
    upper: options.entryPrice * options.upperRatio,
    sizeUsd: options.sizeUsd,
  };
  const samples = sampleCurves(range, options);

  return {
    samples,
    entryPrice: options.entryPrice,
    lower: range.lower,
    upper: range.upper,
    priceMin: samples[0]!.price,
    priceMax: samples[samples.length - 1]!.price,
    sizeUsd: options.sizeUsd,
    ...valueBounds(samples),
  };
}

/** The sample points, from the low end of the span to the high end. */
function sampleCurves(range: RangePosition, options: FigureOptions): readonly CurveSample[] {
  const samples: CurveSample[] = [];
  const growth = FIGURE_SPAN ** 2;

  for (let index = 0; index < options.steps; index += 1) {
    const ratio = (1 / FIGURE_SPAN) * growth ** (index / (options.steps - 1));
    const price = options.entryPrice * ratio;

    samples.push({
      price,
      positionUsd: positionValueAt(range, options.entryPrice, price),
      holdUsd: holdValueAt(range, options.entryPrice, price),
    });
  }

  return samples;
}

/**
 * The vertical extent of both curves, padded.
 *
 * Both curves share one axis on purpose: two independent scales would each fill
 * the plot and the gap between them — the thing the figure is about — would be
 * meaningless.
 */
function valueBounds(samples: readonly CurveSample[]): {
  readonly valueMin: number;
  readonly valueMax: number;
} {
  const values = samples.flatMap((sample) => [sample.positionUsd, sample.holdUsd]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = (high - low) * 0.1;

  return { valueMin: low - pad, valueMax: high + pad };
}

/**
 * `positionValueAt` already rejects a range the entry price does not sit inside,
 * but it would accept a single sample point, and `steps - 1` would then divide by
 * zero and produce `NaN` coordinates that the path silently drops.
 */
function assertOptions(options: FigureOptions): void {
  if (!Number.isInteger(options.steps) || options.steps < 2) {
    throw new RangeError(
      `clmmFigure: steps must be an integer of at least 2, got ${String(options.steps)}.`,
    );
  }
  if (!(options.lowerRatio > 0) || !(options.upperRatio > options.lowerRatio)) {
    throw new RangeError(
      `clmmFigure: lowerRatio and upperRatio must be positive and ordered, got ` +
        `${String(options.lowerRatio)} and ${String(options.upperRatio)}.`,
    );
  }
}
