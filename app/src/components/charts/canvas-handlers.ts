/**
 * The `<svg>`'s event handlers, as props.
 *
 * ## Why they are built here rather than inline
 *
 * Three handlers share one rule — "the selection follows the sample nearest the
 * pointer, or the next sample after a keypress, and it clears when the reader leaves"
 * — and the rules themselves are pure functions in `chart-interaction.ts`. Assembling
 * them here keeps the drawing component to markup, and means the wiring can be read
 * in one place instead of being spread across four JSX attributes.
 *
 * ## Why `onBlur` and `onPointerLeave` do the same thing
 *
 * Both mean "the reader has stopped reading". Keeping a stale selection after either
 * one would leave a number in the readout that the reader never asked for, sitting
 * where a measured value goes.
 */
import type { ChartSelection } from "./useChartSelection.js";

export type CanvasHandlers = {
  readonly onKeyDown: (event: React.KeyboardEvent<SVGSVGElement>) => void;
  readonly onBlur: () => void;
  readonly onPointerMove: (event: React.PointerEvent<SVGSVGElement>) => void;
  readonly onPointerLeave: () => void;
};

export function canvasHandlers(
  selection: ChartSelection,
  xs: readonly number[],
): CanvasHandlers {
  return {
    onKeyDown: (event) => selection.onKeyDown(event, xs.length),
    onBlur: selection.onLeave,
    onPointerMove: (event) => selection.onPointerMove(event, xs),
    onPointerLeave: selection.onLeave,
  };
}
