/**
 * What the curve screen must say about its own limits, in one place.
 *
 * ## Why this is not page copy
 *
 * The curve is the screen where a reader is most likely to hear advice the model
 * cannot give. A rising line looks like a recommendation, and the honest reading of
 * this particular rising line is narrower than that: the model has no width term in
 * the pool share, because tick-level liquidity is not in the Coingecko API. So the
 * curve rises because a wider range is in range more often, not because the capital
 * is working harder — and the trade-off a real CLMM has is absent.
 *
 * Keeping the paragraph beside the chart it qualifies means a test can assert it is
 * on the page. A disclosure that lives in a docs folder is a disclosure the screen
 * does not make.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";

export const CURVE_DISCLOSURE =
  "This curve is the same engine the result page runs, swept across width. It rises " +
  "because a wider range is in range for more of the window, not because the position " +
  "earns more per dollar: the model has no capital-efficiency term, because tick-level " +
  "liquidity is not in the Coingecko API. Read the point where the curve stops rising, " +
  "not the end it stops at.";

/**
 * The skipped-point sentence, naming the reason rather than only the count.
 *
 * A count with no explanation reads like a bug. The reason is structural and known:
 * the sweep runs to the configured maximum, and a 100% half-width puts the lower
 * bound at zero, which `computeBounds` refuses.
 */
export function skippedSentence(skipped: number, maxWidthPct: number): string {
  if (skipped === 0) return "Every width in the sweep was simulated.";

  const plural = skipped === 1 ? "width" : "widths";
  const verb = skipped === 1 ? "is" : "are";
  const widest = formatPctPoints(maxWidthPct, 0);

  return (
    `${skipped} ${plural} could not be simulated and ${verb} not drawn. ` +
    `The sweep runs to ±${widest}, and a 100% half-width would put the lower bound ` +
    "at zero, which is not a price."
  );
}
