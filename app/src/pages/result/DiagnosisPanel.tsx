/**
 * The score audit panel: what the published number is actually made of.
 *
 * ## Why this sits under the health breakdown and not above it
 *
 * The breakdown is the score; this is a statement about the breakdown. Putting the
 * audit first would mean a reader met "45 of 100 points are one quantity" before
 * seeing which 45, and the sentence would read as a retraction of a number they had
 * not yet seen. Below the bars, each claim points at something visible above it.
 *
 * ## Why the heading names the score rather than the position
 *
 * Every other panel on this card answers a question about the range. This one does
 * not, and the heading is where that is made obvious. A heading like "Range
 * diagnosis" would promise a verdict on the position and then deliver an accounting
 * of the score.
 *
 * ## Why the lines use their own class
 *
 * `.diagnosis__line` rather than `.assumption`, for the same reason the resolution
 * and venue panels use theirs: `result-card-render.test.tsx` counts `.assumption`
 * paragraphs to prove seven figures produce seven claims, and panel lines under that
 * class would make the count uninterpretable.
 */
import type { DiagnosisPanel as Panel } from "./diagnosis-lines.js";

export function DiagnosisPanel({ panel }: { readonly panel: Panel }) {
  return (
    <section className="diagnosis" aria-labelledby="diagnosis-heading">
      <h2 className="diagnosis__heading" id="diagnosis-heading">
        What this score is made of
      </h2>
      <p className="diagnosis__disclosure">
        An audit of the number above, computed from the same run. It changes nothing
        about the score and reweights nothing.
      </p>

      <div className="diagnosis__group" aria-label="Score audit">
        {panel.lines.map((line) => (
          <p
            key={line.key}
            className={
              line.kind === "unavailable" ? "diagnosis__line diagnosis__line--missing" : "diagnosis__line"
            }
          >
            {line.text}
          </p>
        ))}
      </div>
    </section>
  );
}
