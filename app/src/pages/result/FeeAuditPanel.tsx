/**
 * The fee audit panel: what the recorded trades say the fee actually was.
 *
 * ## Why this sits under the score audit and above the links
 *
 * The card's own fee figure comes from the daily model, and every panel above this
 * one qualifies a *different* number — resolution qualifies the window, venues
 * qualify the pool choice, the score audit qualifies the health breakdown. This is
 * the last qualification of a figure the reader has already met, so it belongs at
 * the end of the numbers and before the ways out of the card.
 *
 * ## Why the heading names the fee rather than the position
 *
 * A heading like "Is this range earning?" would promise a verdict on the position
 * and then deliver an accounting of one day's arithmetic. The panel answers "was
 * the fee estimate right?", and the heading says so. That is also what keeps the
 * one-question contract: the subject is a published number, never the range.
 *
 * ## Why the disclosure names the day
 *
 * The card's fee covers a 30- or 90-day window; the tape covers **one** day. A
 * reader who took the audited day for the whole window would read a correction as
 * a total. The disclosure states the difference before the first line is read.
 *
 * ## Why the lines use their own class
 *
 * `.fee-audit__line` rather than `.assumption`, for the same reason the resolution,
 * venue and score panels use theirs: `result-card-render.test.tsx` counts
 * `.assumption` paragraphs to prove seven figures produce seven claims, and panel
 * lines under that class would make the count uninterpretable.
 */
import type { FeeAuditPanel as Panel } from "./fee-audit-lines.js";

const LINE_CLASS: Readonly<Record<string, string>> = {
  finding: "fee-audit__line",
  missing: "fee-audit__line fee-audit__line--missing",
  pending: "fee-audit__line fee-audit__line--pending",
};

export function FeeAuditPanel({ panel }: { readonly panel: Panel }) {
  return (
    <section className="fee-audit" aria-labelledby="fee-audit-heading">
      <h2 className="fee-audit__heading" id="fee-audit-heading">
        Was this fee estimate right?
      </h2>
      <p className="fee-audit__disclosure">
        The fee above comes from the daily model, which reads one close per day. This
        compares it against the trades that actually happened on a single recorded
        day. It reports what the number was worth, not whether the range is a good one.
      </p>

      <div className="fee-audit__group" aria-label="Fee audit">
        {panel.lines.map((line) => (
          <p key={line.key} className={LINE_CLASS[line.kind] ?? "fee-audit__line"}>
            {line.text}
          </p>
        ))}
      </div>
    </section>
  );
}
