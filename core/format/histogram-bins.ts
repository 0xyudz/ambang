/**
 * Histogram bins, chosen so a reader can compare a bar to the axis.
 *
 * ## Why the bins are nice numbers
 *
 * Equal-width bins over `[min, max]` with a raw step of `(max - min) / 20` produce
 * edges like `-0.14639, -0.12612, …`, which no reader can place against an axis
 * label. Snapping the step to 1/2/5 times a power of ten costs a bin or two and
 * buys edges a reader can check: `-15%`, `-10%`, `-5%`, `0%`.
 *
 * ## Why a single-valued sample is one bar
 *
 * Every outcome identical is a real result — a snapshot with one entry date, or a
 * range that behaved the same way every time. Splitting that into twenty bins
 * would draw one bar surrounded by nineteen empty ones and read as a distribution
 * with a spike, which is a different claim. One bin holding everything says what
 * happened.
 */
import { niceStep } from "./chart-scale.js";

export type HistogramBin = {
  readonly from: number;
  readonly to: number;
  readonly count: number;
};

/**
 * Counts `values` into at most roughly `targetBins` bins.
 *
 * The last bin includes its upper edge, so the maximum value is counted rather
 * than dropped by a `<` comparison. That is the only asymmetry in the function and
 * it is the one that matters: a histogram that loses its own maximum understates
 * the tail.
 */
export function histogramBins(values: readonly number[], targetBins: number): readonly HistogramBin[] {
  assertTarget(targetBins);
  if (values.length === 0) return [];

  const plan = binPlan(values, targetBins);
  if (plan.kind === "single") {
    return [{ from: plan.value, to: plan.value, count: values.length }];
  }

  const counts = countsOf(values, plan);

  return plan.edges.slice(0, -1).map((from, index) => ({
    from,
    to: plan.edges[index + 1] ?? from,
    count: counts[index] ?? 0,
  }));
}

function assertTarget(target: number): void {
  if (Number.isInteger(target) && target >= 1) return;

  throw new RangeError(`histogramBins: targetBins must be a positive integer, got ${String(target)}.`);
}

/**
 * Where the bins start, how wide they are, and every edge between them.
 *
 * `single` is not a degenerate case to be repaired: every value identical is a real
 * result, and one bin holding all of them says what happened, where twenty bins
 * would draw a spike surrounded by emptiness.
 */
type BinPlan =
  | { readonly kind: "single"; readonly value: number }
  | {
      readonly kind: "bins";
      readonly start: number;
      readonly step: number;
      /** Left edges plus the final right edge, so there is one more edge than bins. */
      readonly edges: readonly number[];
    };

function binPlan(values: readonly number[], targetBins: number): BinPlan {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    throw new RangeError("histogramBins: every value must be finite.");
  }
  if (min === max) return { kind: "single", value: min };

  const step = niceStep((max - min) / targetBins);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;

  return { kind: "bins", start, step, edges: binEdges(start, end, step) };
}

/**
 * One count per bin, in a plain array.
 *
 * Counts live outside `HistogramBin` because the type is readonly all the way down:
 * a bin that could be mutated after it was handed out would be a count changing
 * under a renderer that had already drawn it.
 *
 * The index divides by the *unsnapped* step and clamps, so an edge that snapped a
 * hair downward cannot push a value past the end of the array.
 */
function countsOf(
  values: readonly number[],
  plan: Extract<BinPlan, { readonly kind: "bins" }>,
): readonly number[] {
  const counts = new Array<number>(plan.edges.length - 1).fill(0);

  for (const value of values) {
    const index = Math.min(counts.length - 1, Math.floor((value - plan.start) / plan.step));
    counts[index] = (counts[index] ?? 0) + 1;
  }

  return counts;
}

/**
 * Every bin edge, left to right, with the final right edge appended.
 *
 * The loop walks with `+= step`, which accumulates float error over twenty bins, so
 * each edge is snapped before it is stored.
 */
function binEdges(start: number, end: number, step: number): readonly number[] {
  const edges: number[] = [];

  for (let edge = start; edge < end - step / 2; edge += step) {
    edges.push(snap(edge, step));
  }

  return [...edges, snap(end, step)];
}

/**
 * Strips the binary floating-point noise a step like `0.05` accumulates, so a bin
 * edge reads `0.15` and not `0.15000000000000002`.
 *
 * `toPrecision` is not enough on its own. A step of `0.05` walked three times lands
 * on `-1.38777878078e-17` instead of `0`, and twelve significant digits faithfully
 * preserve that epsilon — the bin edge would then print as an exponent and the axis
 * would label a bin with a number no reader recognises. So the value is rounded to
 * the step's own decimal resolution instead, which turns the epsilon into a true zero.
 *
 * The resolution is derived from the step, not fixed: a step of `5` needs no decimals
 * and a step of `0.001` needs several, and one constant would be wrong for one of them.
 */
function snap(value: number, step: number): number {
  const decimals = Math.min(12, Math.max(0, -Math.floor(Math.log10(step)) + 2));

  return Number(value.toFixed(decimals));
}

/**
 * The value span the bars occupy, taken from the bin edges rather than the data.
 *
 * The chart draws a bar at the position of its lower edge, so the axis domain has
 * to be the bins' own span or every bar would sit slightly off its interval. This
 * is the domain the histogram's value axis is built from, and it is deliberately
 * wider than `[min, max]` of the samples — that is what makes the edges round.
 */
export function binsDomain(bins: readonly HistogramBin[]): { readonly min: number; readonly max: number } {
  const first = bins[0];
  const last = bins[bins.length - 1];
  if (first === undefined || last === undefined) return { min: 0, max: 1 };

  return { min: first.from, max: last.to };
}
