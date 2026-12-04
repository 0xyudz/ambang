/**
 * The score audit panel's lines, as data.
 *
 * ## Why the panel's subject is the score and not the position
 *
 * Every other panel on the card answers a question about the range. This one answers
 * a question about *the number the card published* — how much of it is independent
 * evidence, and how much of it is a description of width. Keeping that distinction in
 * the module's shape is what stops it drifting into a verdict.
 *
 * ## Why an unavailable diagnosis still produces a sentence
 *
 * A panel that renders nothing is indistinguishable from one that measured and found
 * nothing to report, and "the score has no redundancy" is a real finding this product
 * could be misread as making. So the no-diagnosis state says why it could not run.
 */
import { diagnosisLines } from "../../../../core/format/diagnosis-copy.js";
import type { PositionDiagnosis } from "../../../../core/types/diagnosis.js";

export type DiagnosisLine = {
  readonly key: string;
  readonly text: string;
  readonly kind: "finding" | "unavailable";
};

export type DiagnosisPanel = {
  readonly lines: readonly DiagnosisLine[];
};

/**
 * Builds the panel.
 *
 * The keys are positional because the copy module decides the order and the panel
 * does not need to know which sentence is which. That is deliberate: a key per
 * sentence would tempt a caller to reorder or omit one, and the order here is the
 * argument — audit first, then what saturated, then the width sweep and its cause.
 */
export function diagnosisPanel(diagnosis: PositionDiagnosis | null): DiagnosisPanel {
  if (diagnosis === null) {
    return {
      lines: [
        {
          key: "diagnosis-unavailable",
          text: "Not measured: the score audit needs the run's own summary and window, and one of them was not available. This is a gap in the audit, not a finding about the score.",
          kind: "unavailable",
        },
      ],
    };
  }

  return {
    lines: diagnosisLines(diagnosis).map((text, index) => ({
      key: `diagnosis-${String(index)}`,
      text,
      kind: "finding",
    })),
  };
}
