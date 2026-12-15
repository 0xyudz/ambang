/**
 * Where the two bounds and the spot fall on the window's own price envelope.
 *
 * ## Why the axis is the window's low and high
 *
 * The design sheet draws the range as a bar with the two bounds marked and the axis running from
 * `$150` to `$210` — a round bracket around the range. There is no such bracket in this product,
 * and inventing one would be choosing an axis nobody measured. The one scale that means something
 * here is where price actually went during the window the run would replay: it is the same window
 * `previewBounds` centred the range on, so a reader can see whether their bounds sit inside the
 * recorded trading range or outside it — which is exactly the judgement the bar exists to support.
 *
 * ## Why the domain is padded
 *
 * A mark at exactly 0% or 100% sits half outside the track, and its label is cut by the card's
 * edge. Eight per cent of the envelope on each side keeps every mark inside the drawn bar. The
 * padding is cosmetic and is stated here so it is not mistaken for data: no price is added to the
 * series, and the axis labels still print the measured low and high rather than the padded ends.
 *
 * ## Why this is arithmetic in its own module
 *
 * A percentage computed inline in JSX is a claim only checkable by rendering and measuring pixels.
 * Here it is a pure function with a test: `at(price)` is the one map, and the component only places
 * what it returns.
 */
import type { BoundsPreviewResult } from "./bounds-preview.js";

/** A resolved preview: the only case a bar can be drawn from. */
export type DrawnPreview = Extract<BoundsPreviewResult, { readonly ok: true }>;

/** The five prices on the bar, positioned as fractions of the drawn track. */
export type RangeBarGeometry = {
  /** The window's lowest low, which is the axis's left end. */
  readonly low: number;
  /** The window's highest high, which is the axis's right end. */
  readonly high: number;
  /** Positions in 0..1 along the track. */
  readonly lowerAt: number;
  readonly upperAt: number;
  readonly entryAt: number;
  readonly spotAt: number;
};

/** How much of the envelope is left as margin at each end, as a fraction of the span. */
const PADDING = 0.08;

/**
 * The bar's geometry, or `null` when the window has no price span to draw against.
 *
 * A single price across the whole window (`low === high`) has no axis: every mark would land on
 * the same point and the bar would claim a range that does not exist. The caller draws no bar and
 * says why, rather than drawing a degenerate one.
 */
export function rangeBarGeometry(preview: DrawnPreview): RangeBarGeometry | null {
  const { windowLow, windowHigh } = preview;
  if (!(windowHigh > windowLow)) return null;

  const span = windowHigh - windowLow;
  const start = windowLow - span * PADDING;
  const end = windowHigh + span * PADDING;
  const at = (price: number): number => clamp01((price - start) / (end - start));

  return {
    low: windowLow,
    high: windowHigh,
    lowerAt: at(preview.bounds.lower),
    upperAt: at(preview.bounds.upper),
    entryAt: at(preview.entryPrice),
    spotAt: at(preview.spot),
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** The band the range occupies, as a left offset and a width, in per cent of the track. */
export function bandOf(geometry: RangeBarGeometry): { readonly left: string; readonly width: string } {
  const left = geometry.lowerAt * 100;
  const width = Math.max(0, (geometry.upperAt - geometry.lowerAt) * 100);

  return { left: `${String(left)}%`, width: `${String(width)}%` };
}
