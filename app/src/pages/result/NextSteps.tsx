/**
 * The three links out of a result.
 *
 * ## Why this sits between the health breakdown and the receipt
 *
 * The receipt is the end of the card: it is the artefact a reader takes away and
 * checks. Anything after it reads as an appendix. The next steps are still part of
 * reading the result — they are where the figures above get tested — so they come
 * before it, and the receipt stays last.
 *
 * ## Why the detail text is visible rather than a `title`
 *
 * A link labelled "See the width curve" does not say what the curve screen does,
 * and a reader who has never seen it has to click to find out. The one-sentence
 * description is what lets them decide whether it is worth clicking. A tooltip
 * would hide exactly the sentence that makes the link a choice rather than a guess.
 */
import { nextSteps } from "./next-steps.js";
import type { NextStepRequest } from "./next-steps.js";

export function NextSteps({ request }: { readonly request: NextStepRequest }) {
  return (
    <nav className="next-steps" aria-labelledby="next-steps-heading">
      <h2 className="next-steps__heading" id="next-steps-heading">
        Where to go next
      </h2>
      <ul className="next-steps__list">
        {nextSteps(request).map((step) => (
          <li className="next-steps__item" key={step.id}>
            <a className="next-steps__link" href={step.href}>
              {step.label}
            </a>
            <p className="next-steps__detail">{step.detail}</p>
          </li>
        ))}
      </ul>
    </nav>
  );
}
