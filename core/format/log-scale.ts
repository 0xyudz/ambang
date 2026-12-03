/**
 * A logarithmic scale and geometric ticks, for a price axis.
 *
 * ## Why this is a separate module from `chart-scale.ts`
 *
 * The two scales answer different questions. A value axis (`$0 … $1,000` of net
 * result) is read additively — the reader asks "how many dollars between these two
 * lines" — so it is linear and its ticks are 1/2/5 steps. A price axis around a
 * range is read multiplicatively: "did it move 2× up or 2× down". Linear ticks on a
 * multiplicative axis are the wrong grid, and the two sets of rules would sit in one
 * file disagreeing about what a round number is.
 *
 * ## Why the price axis has to be logarithmic
 *
 * The methodology figure draws impermanent loss, and IL is a function of the price
 * **ratio**: a 2× move and a 0.5× move lose exactly the same amount. On a linear
 * axis those two moves are not equally far from the entry — the 2× move is three
 * times further right than the 0.5× move is left — so the drawing would show a
 * large loss on the right and a small one on the left while the formula says they
 * are equal. The picture would argue against the sentence above it, which is the
 * same failure as presenting a monotone curve as evidence that wider is better.
 *
 * On a log axis the two moves are equidistant, the curve is visibly symmetric, and
 * the reader can see the property the formula is built on.
 */
import type { NumericRange, Scale } from "./chart-scale.js";

function assertFinite(value: number, where: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`log-scale: ${where} must be finite, got ${String(value)}.`);
  }
}

/**
 * A logarithmic map from a positive domain onto a range.
 *
 * The range may run backwards, exactly as in `scaleOf`, so the same call builds a
 * vertical axis. `domain.min` must be strictly positive: `log(0)` is `-Infinity`,
 * and a chart that silently drew a `NaN` path would look like a data gap.
 *
 * A degenerate domain (`min === max`) maps to the middle of the range rather than
 * dividing by zero, matching `scaleOf`.
 */
export function logScaleOf(domain: NumericRange, range: NumericRange): Scale {
  assertFinite(domain.min, "domain.min");
  assertFinite(domain.max, "domain.max");
  assertFinite(range.min, "range.min");
  assertFinite(range.max, "range.max");

  if (!(domain.min > 0) || !(domain.max > 0)) {
    throw new RangeError(
      `logScaleOf: a logarithmic domain must be positive, got ${String(domain.min)} to ` +
        `${String(domain.max)}.`,
    );
  }

  const low = Math.log(domain.min);
  const span = Math.log(domain.max) - low;
  const rangeSpan = range.max - range.min;

  const at = (value: number): number => {
    if (span === 0) return range.min + rangeSpan / 2;
    return range.min + ((Math.log(value) - low) / span) * rangeSpan;
  };

  const invert = (position: number): number => {
    if (rangeSpan === 0) return domain.min;
    return Math.exp(low + ((position - range.min) / rangeSpan) * span);
  };

  return { domain, range, at, invert };
}

/** The leading digits a geometric tick may take, smallest first. */
const GEOMETRIC_FACTORS = [1, 2, 5] as const;

/**
 * The round prices inside `[min, max]`: 1, 2 or 5 times a power of ten.
 *
 * `target` is a request, not a promise. When the domain holds more candidates than
 * asked for, the coarser sets win — `{1, 5}` before `{1, 2, 5}` — so a crowded axis
 * loses its `2×` labels rather than its readability. A 4× price span around a range
 * therefore labels `$0.50`, `$1.00`, `$2.00`, which are the numbers a reader
 * comparing a bound against the axis actually wants.
 */
export function geometricTicks(min: number, max: number, target: number): readonly number[] {
  assertFinite(min, "min");
  assertFinite(max, "max");
  if (!(min > 0) || max < min) {
    throw new RangeError(
      `geometricTicks: need a positive domain with min <= max, got ${String(min)} to ${String(max)}.`,
    );
  }
  if (!Number.isInteger(target) || target < 1) {
    throw new RangeError(`geometricTicks: target must be a positive integer, got ${String(target)}.`);
  }
  if (min === max) return [min];

  for (const factors of [GEOMETRIC_FACTORS, [1, 5] as const, [1] as const]) {
    const ticks = candidates(min, max, factors);
    if (ticks.length <= target) return ticks;
  }

  return candidates(min, max, [1]);
}

/** Every `factor × 10^decade` inside the domain, deduplicated and sorted. */
function candidates(min: number, max: number, factors: readonly number[]): readonly number[] {
  const firstDecade = Math.floor(Math.log10(min));
  const lastDecade = Math.ceil(Math.log10(max));
  const found = new Set<number>();

  for (let decade = firstDecade; decade <= lastDecade; decade += 1) {
    for (const factor of factors) {
      // `toPrecision` strips the binary noise a power-of-ten multiplication carries,
      // so a tick reads `0.5` and not `0.5000000000000001`.
      const value = Number((factor * 10 ** decade).toPrecision(12));
      if (value >= min && value <= max) found.add(value);
    }
  }

  return [...found].sort((left, right) => left - right);
}
