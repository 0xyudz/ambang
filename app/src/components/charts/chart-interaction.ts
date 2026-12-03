/**
 * The interaction rules of a chart, as pure functions.
 *
 * ## Why the keyboard map is data
 *
 * Arrow keys, Home and End are a small vocabulary with exact semantics, and the
 * difference between "moves one sample" and "moves one pixel" is the difference
 * between reading a measured value and reading an interpolation. Keeping the map
 * here means the semantics can be tested without a DOM, and the component cannot
 * quietly change what an arrow key means.
 *
 * `Home` and `End` are expressed as a delta rather than as a direct index so the
 * component has one code path: every key is a step, and `stepIndex` clamps.
 *
 * ## Why the pointer goes through `pointerToViewBoxX`
 *
 * The conversion from a client coordinate to a viewBox coordinate is one division,
 * but only because the element keeps the viewBox's aspect ratio. That assumption
 * lives in `chart-geometry.ts` beside the viewBox constant, so this module does not
 * restate the width. A second copy of `760` here would be the number that goes
 * stale when the chart is resized for a wider screen.
 */
import { nearestIndex, stepIndex } from "../../../../core/format/chart-guide.js";
import { pointerToViewBoxX } from "./chart-geometry.js";

/**
 * How far each key moves the guide, in samples.
 *
 * `Home`/`End` use the sample count as their delta, which is larger than any list
 * and therefore clamps to the first or last sample. A key not in this table is not
 * ours: the component leaves it alone so page scrolling still works.
 */
export function keyDelta(key: string, count: number): number | null {
  if (key === "ArrowRight") return 1;
  if (key === "ArrowLeft") return -1;
  if (key === "Home") return -count;
  if (key === "End") return count;
  return null;
}

/** The next selected index after a keypress, or `null` when the key is not ours. */
export function indexAfterKey(
  key: string,
  current: number | null,
  count: number,
): number | null {
  const delta = keyDelta(key, count);
  if (delta === null) return null;

  return stepIndex(current, delta, count);
}

/**
 * The sample a pointer is nearest, from a client x and the element's box.
 *
 * `xs` are viewBox positions, which is what the chart already has from its x scale,
 * so the nearest-sample search compares like with like. A detached element reports
 * `width: 0` on the first paint inside a hidden container, and `pointerToViewBoxX`
 * answers the plot's left edge for that; the resulting index is the first sample,
 * which is harmless and disappears on the next real move.
 */
export function indexAtPointer(
  clientX: number,
  box: { readonly left: number; readonly width: number },
  xs: readonly number[],
): number | null {
  return nearestIndex(xs, pointerToViewBoxX(clientX, box));
}
