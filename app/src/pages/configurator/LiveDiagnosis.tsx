/**
 * What a live record's own numbers say about the estimate below the form.
 *
 * ## Why this panel sits under the authorization panel
 *
 * The authorization panel states the contract: a live reading is not evidence, so no receipted
 * run is offered. That sentence is identical on every live pool. This panel is the *measurement*
 * behind it for this pool — the reserve against the volume it supposedly served, the largest
 * price step, how much history the response carried — and it is the reason a reader can tell a
 * healthy pool from a broken reading without leaving the screen.
 *
 * ## Why an empty list renders nothing
 *
 * `diagnoseLive` returns no findings for a record whose numbers are consistent. Rendering an empty
 * card with a heading would make the panel look like a checklist that happened to be blank, and a
 * reader would learn to skip it. Nothing to say means nothing on the screen.
 *
 * ## Why the values are `Observation`s and not bespoke markup
 *
 * They are the same object as the historical observations above: a label, a value or its reason,
 * and a clause saying what the value is a claim about. Reusing `ObservationList` means the absence
 * rule — a reason printed in the value's own place, never a dash behind a hover — is applied by one
 * component rather than re-implemented here.
 */
import { ObservationList } from "./ObservationList.js";
import { diagnoseLive } from "./live-diagnosis.js";
import type { SizingSubject } from "./sizing-subject.js";

/**
 * The findings panel, or nothing at all for a committed subject.
 *
 * ## Why the source check is here and not in `diagnoseLive`
 *
 * `diagnoseLive` measures a record's numbers, and a committed snapshot's numbers could in
 * principle trip the same thresholds. But the committed path already has its own review: the
 * registry, the classifier and the authorization panel, which names the rule that fired and the
 * evidence that is missing. Adding a second diagnosis panel under it would be a second opinion
 * about one decision, and it would move every pinned sentence on the committed screen. So the
 * panel is live-only by construction, and the committed path renders exactly what it rendered
 * before.
 */
export function LiveDiagnosis({ subject }: { readonly subject: SizingSubject }) {
  if (subject.words.source !== "live") return null;

  const findings = diagnoseLive(subject);
  if (findings.length === 0) return null;

  return (
    <section className="configurator__block configurator__diagnosis" aria-labelledby="diagnosis-heading">
      <h2 id="diagnosis-heading" className="configurator__block-title">
        What this reading's own numbers say
      </h2>
      <p className="ui-hint">
        Measured from the response this screen read. These rows do not grant authorization — no
        live reading produces a receipt — and they say what is wrong with this one before the
        estimate below runs on it.
      </p>
      <ObservationList items={findings} />
    </section>
  );
}
