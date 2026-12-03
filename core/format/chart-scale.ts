/**
 * Axis scales and tick selection, for the hand-built SVG charts.
 *
 * ## Why this is in `core/format/` and not in a component
 *
 * Where a dot lands is arithmetic, and arithmetic that only exists inside a
 * component can only be tested by rendering the component. Every chart in this
 * product makes a claim with geometry — "the curve flattens here", "the fifth
 * percentile sits there" — and a scale that mapped values wrongly would move the
 * claim while leaving the numbers beside it correct. So the mapping is a pure
 * function with its own test, and the components only draw what it returns.
 *
 * ## Ticks are chosen, not sampled
 *
 * `[0, 247.3, 494.6, 741.9, 989.2]` is a correct set of ticks and a bad axis: a
 * reader cannot divide by 247.3 in their head. `niceTicks` snaps the step to
 * 1, 2, 5 or 10 times a power of ten, so the labels are `$0`, `$250`, `$500`,
 * `$750`, `$1,000` — values a reader can compare against the line by eye.
 *
 * The step is chosen from the requested tick count, not from the data's decimal
 * places, because the target is legibility rather than exactness. The domain is
 * never widened to meet a tick: the first and last tick simply sit inside the
 * data, so the drawing spans exactly the range that was measured.
 */

export type NumericRange = { readonly min: number; readonly max: number };

export type Scale = {
  readonly domain: NumericRange;
  readonly range: NumericRange;
  /** Maps a domain value to a position in range units. */
  readonly at: (value: number) => number;
  /** Maps a position back to a domain value. The inverse of `at`. */
  readonly invert: (position: number) => number;
};

function assertFinite(value: number, where: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`chart-scale: ${where} must be finite, got ${String(value)}.`);
  }
}

function assertRange(range: NumericRange, where: string): void {
  assertFinite(range.min, `${where}.min`);
  assertFinite(range.max, `${where}.max`);
}

/**
 * A linear map between two intervals.
 *
 * The range may run backwards, which is how an SVG y-axis is built: screen
 * coordinates grow downward while values grow upward, so the y scale is given
 * `{ min: bottom, max: top }`. Making that the caller's decision rather than a
 * flip inside the chart means a chart cannot accidentally draw upside down and
 * look plausible.
 *
 * A degenerate domain (min === max) maps every value to the middle of the range
 * rather than dividing by zero. That is the honest drawing of "there is only one
 * value": a flat line in the centre, not a `NaN` that silently removes the path.
 */
export function scaleOf(domain: NumericRange, range: NumericRange): Scale {
  assertRange(domain, "domain");
  assertRange(range, "range");

  const domainSpan = domain.max - domain.min;
  const rangeSpan = range.max - range.min;

  const at = (value: number): number => {
    if (domainSpan === 0) return range.min + rangeSpan / 2;
    return range.min + ((value - domain.min) / domainSpan) * rangeSpan;
  };

  const invert = (position: number): number => {
    if (rangeSpan === 0) return domain.min;
    return domain.min + ((position - range.min) / rangeSpan) * domainSpan;
  };

  return { domain, range, at, invert };
}

/**
 * The ticks to label between `min` and `max`, at a 1/2/5 step.
 *
 * `target` is a request, not a promise: the answer is whatever the nearest nice
 * step produces, which is usually within one of it. Fewer than one tick is
 * possible on a narrow domain, and that is not an error — the chart still has an
 * axis line and a data range.
 */
export function niceTicks(min: number, max: number, target: number): readonly number[] {
  assertFinite(min, "min");
  assertFinite(max, "max");
  if (max < min) {
    throw new RangeError(`chart-scale: min ${String(min)} is above max ${String(max)}.`);
  }
  if (!Number.isInteger(target) || target < 1) {
    throw new RangeError(`chart-scale: target must be a positive integer, got ${String(target)}.`);
  }
  if (min === max) return [min];

  const step = niceTickStep(min, max, target);
  const ticks: number[] = [];

  // Index-based rather than accumulating: `0.1 + 0.1 + 0.1` is not `0.3`, and a
  // drifting tick would put a label a pixel away from its own grid line.
  for (let index = Math.ceil(min / step - 1e-9); index <= Math.floor(max / step + 1e-9); index += 1) {
    ticks.push(roundToStep(index * step));
  }

  return ticks;
}

/**
 * The 1/2/5 step that lands closest to the requested tick count.
 *
 * ## Why this is not `niceStep`
 *
 * `niceStep` rounds **up**, which is right for histogram bins — a bin has to be at
 * least as wide as its share of the range, or the range would need more bins than
 * asked for — and wrong for an axis. Rounding up throws ticks away: the measured
 * curve's value domain is `-$81` to `$992`, and a `$500` step leaves two labels
 * (`$0`, `$500`) on a chart whose data reaches `$992`. The top half of the plot has
 * no reference point at all and the reader is interpolating.
 *
 * ## Why the count decides, not the ratio
 *
 * Snapping the raw share to the nearest candidate is the obvious repair and it
 * overshoots: a `0.00000125` share on a narrow domain snaps down to `0.000001` and
 * turns a request for eight labels into eleven. The count is what the axis actually
 * needs, so the candidates are enumerated and the one whose *count* is closest wins.
 * A tie goes to the smaller step, because a crowded axis is readable and a blank one
 * is not.
 */
export function niceTickStep(min: number, max: number, target: number): number {
  const span = max - min;
  if (!(span > 0)) {
    throw new RangeError(`chart-scale: span must be positive, got ${String(span)}.`);
  }

  const candidates = candidateSteps(span / target);
  const best = candidates.reduce((winner, step) =>
    betterStep(step, winner, { min, max, target }),
  );

  return best;
}

/**
 * The 1/2/5 steps spanning one decade either side of the raw share.
 *
 * Either side, because the count for a step is not monotonic in the step: the
 * candidate that fits best can sit a decade away from the raw share when the domain
 * starts or ends just off a round number.
 */
function candidateSteps(raw: number): readonly number[] {
  const exponent = Math.floor(Math.log10(raw));

  return [-1, 0, 1].flatMap((offset) =>
    NICE_FACTORS.map((factor) => factor * 10 ** (exponent + offset)),
  );
}

/** How many labels a step would put inside the domain. */
function tickCount(min: number, max: number, step: number): number {
  const first = Math.ceil(min / step - 1e-9);
  const last = Math.floor(max / step + 1e-9);

  return Math.max(0, last - first + 1);
}

/** Whether `candidate` is a better step than `incumbent`, by count then by width. */
function betterStep(
  candidate: number,
  incumbent: number,
  domain: { readonly min: number; readonly max: number; readonly target: number },
): number {
  const distance = (step: number): number =>
    Math.abs(tickCount(domain.min, domain.max, step) - domain.target);

  if (distance(candidate) !== distance(incumbent)) {
    return distance(candidate) < distance(incumbent) ? candidate : incumbent;
  }

  return candidate < incumbent ? candidate : incumbent;
}

/**
 * The nearest 1/2/5 step at or above `raw`.
 *
 * Exported because the histogram needs the same rule for its bin edges. Two copies
 * of "what counts as a round number" would drift, and the axis and the bins would
 * then disagree about which numbers are round.
 *
 * `Math.log10(0)` is `-Infinity`, so a zero-width domain is rejected by the
 * caller before this runs; the guard here is for a negative step, which would
 * make the tick loop run backwards forever.
 */
export function niceStep(raw: number): number {
  if (!(raw > 0)) {
    throw new RangeError(`chart-scale: step must be positive, got ${String(raw)}.`);
  }

  const exponent = Math.floor(Math.log10(raw));
  const magnitude = 10 ** exponent;
  const fraction = raw / magnitude;

  return niceFactor(fraction) * magnitude;
}

/**
 * The candidates for a step's leading digit, smallest first.
 *
 * The first factor at or above the raw fraction wins, so `2.3` becomes `5` and
 * `1.0` stays `1`. Written as a list rather than a ternary chain because a chain
 * is where an off-by-one in the comparison hides.
 */
const NICE_FACTORS = [1, 2, 5] as const;

function niceFactor(fraction: number): number {
  return NICE_FACTORS.find((factor) => fraction <= factor) ?? 10;
}

/**
 * Strips the binary floating-point noise a multiple of `0.1` carries, so a tick
 * reads `0.3` and not `0.30000000000000004`.
 *
 * `toPrecision(12)` is well inside a double's 15–17 significant digits and far
 * outside anything an axis label needs, so it cannot round a real value.
 */
function roundToStep(value: number): number {
  return Number(value.toPrecision(12));
}
