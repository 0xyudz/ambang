/**
 * The fee audit panel's lines, as data.
 *
 * ## Why the panel's subject is the fee and not the position
 *
 * Every other panel on this card answers a question about the range. This one
 * answers a question about *a number the card published*: the fee estimate, and
 * whether the recorded trades agree with it. That distinction is what keeps the
 * one-question contract intact — a sentence about "the model charged $0.00 for a
 * day that traded" is a statement about arithmetic, not advice about a range.
 *
 * ## Why a pending state is a line rather than a blank
 *
 * The tape is fetched beside the card, so for a moment there is nothing to say.
 * Rendering the section empty would make a loading panel indistinguishable from a
 * panel that measured and found nothing, and the second is a finding this product
 * must not appear to make by accident.
 *
 * ## Why an error is a line rather than a thrown exception
 *
 * A tape that exists but does not parse means a committed file is wrong. That is
 * worth reporting, but it must not take down a card whose own numbers are correct
 * and verified — so the message becomes a sentence in the panel.
 */
import { feeAuditLines } from "../../../../core/format/fee-audit-copy.js";
import type { FeeAuditState } from "./useFeeAudit.js";

export type FeeAuditLine = {
  readonly key: string;
  readonly text: string;
  readonly kind: "finding" | "missing" | "pending";
};

export type FeeAuditPanel = {
  readonly lines: readonly FeeAuditLine[];
};

/**
 * Builds the panel from the hook's state.
 *
 * The keys are positional because the copy module decides the order and the panel
 * does not need to know which sentence is which. That is deliberate: a key per
 * sentence would tempt a caller to reorder or omit one, and the order here is the
 * argument — the two fees, then which way the model was wrong, then how much of
 * the day the tape actually saw.
 */
export function feeAuditPanel(state: FeeAuditState): FeeAuditPanel {
  if (state.status === "loading") {
    return {
      lines: [
        {
          key: "fee-audit-pending",
          text: "Reading the recorded trades for this pool and day…",
          kind: "pending",
        },
      ],
    };
  }

  if (state.status === "error") {
    return {
      lines: [
        {
          key: "fee-audit-error",
          text: `Not measured: the recorded tape could not be read — ${state.message} The fee above is still the model's estimate.`,
          kind: "missing",
        },
      ],
    };
  }

  // An unavailable outcome is styled as a gap rather than a finding: the sentence
  // begins "Not measured:", and colouring it like a result would undercut that.
  const kind = state.outcome.kind === "unavailable" ? "missing" : "finding";

  return {
    lines: feeAuditLines(state.outcome).map((text, index) => ({
      key: `fee-audit-${String(index)}`,
      text,
      kind,
    })),
  };
}
