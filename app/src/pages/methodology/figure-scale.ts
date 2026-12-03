/**
 * The two scales the CLMM figure draws in, built once per render.
 *
 * ## Why the scales are a function
 *
 * `Formula.tsx` needs the same two mappings in five places: the value axis, the
 * price axis, both curves, the two bound rules and the entry marker. Building them
 * inside the component would mean either recomputing a scale per element or passing
 * four numbers around; building them here means the figure has exactly one
 * definition of where a price or a value lands.
 *
 * ## Why the y range runs backwards
 *
 * Screen coordinates grow downward and values grow upward, so the y scale is given
 * `{ min: bottom, max: top }`. That inversion is a property of the scale, not of
 * every call site — a chart cannot then draw upside down and still look plausible.
 */
import { scaleOf } from "../../../../core/format/chart-scale.js";
import { logScaleOf } from "../../../../core/format/log-scale.js";
import { PLOT } from "../../components/charts/chart-geometry.js";
import type { ClmmFigure } from "./curve-points.js";
import type { Scale } from "../../../../core/format/chart-scale.js";

export type { Scale } from "../../../../core/format/chart-scale.js";
export type { ScreenPoint } from "../../components/charts/chart-geometry.js";

export type FigureScales = {
  /**
   * Price to horizontal position, logarithmically.
   *
   * Not linear: impermanent loss is a function of the price ratio, so a 2× move and
   * a 0.5× move must be equally far from the entry on screen. On a linear axis the
   * 2× move sits three times further right than the 0.5× move sits left, and the
   * figure would show a large loss on one side and a small one on the other while
   * the formula above it says they are equal.
   */
  readonly x: Scale;
  /** Position value to vertical position. Linear, and inverted. */
  readonly y: Scale;
};

/** Both axes of the figure, over the domain `clmmFigure` computed. */
export function figureScales(figure: ClmmFigure): FigureScales {
  return {
    x: logScaleOf(
      { min: figure.priceMin, max: figure.priceMax },
      { min: PLOT.left, max: PLOT.right },
    ),
    y: scaleOf(
      { min: figure.valueMin, max: figure.valueMax },
      { min: PLOT.bottom, max: PLOT.top },
    ),
  };
}
