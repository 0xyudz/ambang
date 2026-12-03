/**
 * Where the keyboard guide lands on a chart.
 *
 * ## Why the guide is index-based
 *
 * A guide that tracked a pixel position would need a pointer, a pointer needs a
 * mouse, and the brief is explicit that a chart which only works with a mouse is
 * half-finished. Indexing by sample means the guide always sits on a measured
 * value, the arrow keys have an unambiguous step, and the tooltip never reports a
 * number the engine did not produce by interpolating between two it did.
 *
 * ## Ties go to the lower index
 *
 * Two samples equidistant from the pointer is the normal case when the pointer
 * lands exactly between two bars. Picking the earlier one is a decision that has
 * to be made somewhere; making it here, once, means the keyboard and the pointer
 * cannot disagree about which sample is selected.
 */

/**
 * The index of the sample nearest `x`, or `null` when there are no samples.
 *
 * A non-finite `x` throws rather than returning `null`: `null` already means
 * "there is nothing to point at", and a `NaN` reaching here means the caller
 * computed a position from a broken scale, which is a bug worth seeing.
 */
export function nearestIndex(xs: readonly number[], x: number): number | null {
  if (!Number.isFinite(x)) {
    throw new RangeError(`chart-guide: x must be finite, got ${String(x)}.`);
  }
  if (xs.length === 0) return null;

  let bestIndex = 0;
  let bestDistance = Math.abs(xs[0]! - x);

  for (let index = 1; index < xs.length; index += 1) {
    const distance = Math.abs(xs[index]! - x);
    if (distance < bestDistance) {
      bestIndex = index;
      bestDistance = distance;
    }
  }

  return bestIndex;
}

/**
 * Moves the guide by `delta` samples, clamped to the ends.
 *
 * Clamping rather than wrapping: a guide that jumped from the last sample back to
 * the first would look like the arrow key had stopped working, and a reader
 * holding the key down would never be able to tell they had reached the end.
 *
 * `current` is `null` before the first keypress. Forward from nothing starts at
 * the first sample and backward starts at the last, which is what a reader
 * pressing Right then Left expects.
 */
export function stepIndex(current: number | null, delta: number, count: number): number {
  if (!Number.isInteger(delta)) {
    throw new RangeError(`chart-guide: delta must be an integer, got ${String(delta)}.`);
  }
  if (count <= 0) return 0;
  if (current === null) return delta >= 0 ? 0 : count - 1;

  return Math.min(count - 1, Math.max(0, current + delta));
}
