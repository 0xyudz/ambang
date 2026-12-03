/**
 * One row of the judge lab: the claim, the verdict, the value, the time.
 *
 * ## Why the value is visible text and not a tooltip
 *
 * The whole point of the page is that a judge can read the numbers and check them.
 * A row that said "passed" with the value behind a hover would be a status light,
 * and a status light is exactly what a credibility page must not be.
 *
 * ## Why the expected value is shown even on a green row
 *
 * "−5.72%" alone does not say what it was compared against. Showing both halves
 * means a reader who knows the formula can see that the comparison is the right one,
 * not merely that it succeeded.
 *
 * ## Why the failure detail is a paragraph rather than a badge
 *
 * A red row has to say *why*: which pool, which width, which numbers. The sentence is
 * already computed by the check (`CheckOutcome.detail`), so this component only
 * decides where it goes.
 */
import type { CheckResult } from "./checks.js";

export function CheckRow({ result }: { readonly result: CheckResult }) {
  const { outcome } = result;

  return (
    <li
      className="check"
      data-passed={outcome.passed ? "true" : "false"}
      aria-label={`${result.name}: ${outcome.passed ? "passed" : "failed"}`}
    >
      <div className="check__head">
        <span className="check__mark" aria-hidden="true">
          {outcome.passed ? "✓" : "✗"}
        </span>
        <h3 className="check__name">{result.name}</h3>
        <span className="check__time num">{result.elapsedMs.toFixed(1)} ms</span>
      </div>
      <p className="check__values num">
        <span className="check__actual">{outcome.actual}</span>
        <span className="check__versus" aria-label="expected">
          expected {outcome.expected}
        </span>
      </p>
      <p className="check__detail">{outcome.detail}</p>
      <p className="check__why">{result.why}</p>
    </li>
  );
}
