/**
 * The computed headline above the curve.
 *
 * ## Why each sentence is its own paragraph
 *
 * The four findings are four separate claims: what each curve peaks at, whether
 * costs moved the peak, and where the rise is 90% complete. Run together they read
 * as one long caption and a reader skims past the one that matters — which, on this
 * data, is the last one: the curve is monotone, so the useful question is where it
 * stops rising, not which end wins.
 *
 * The sentences come from `core/format/curve-claim.ts`, which derives them from the
 * curves. Nothing here is written by hand, so a change in the data changes the
 * claim.
 */
import type { CurveFinding } from "../../../../core/format/curve-claim.js";

export function CurveHeadline({ finding }: { readonly finding: CurveFinding }) {
  return (
    <div className="curve-headline">
      <p className="curve-headline__line">{finding.withoutCosts}</p>
      <p className="curve-headline__line">{finding.withCosts}</p>
      <p className="curve-headline__line curve-headline__line--shift">{finding.shift}</p>
      <p className="curve-headline__line curve-headline__line--flatten">{finding.flatten}</p>
    </div>
  );
}
