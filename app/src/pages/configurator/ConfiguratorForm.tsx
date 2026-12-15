/**
 * The configure step: four inputs, a live bounds preview, the evidence behind them, and
 * one action offered only when the pool may actually be run.
 *
 * ## Why the review sections are below the form rather than beside it
 *
 * The two columns are the form and the consequence of the form: inputs on the left, the
 * absolute bounds they produce on the right. Everything else — where each number came
 * from, what the candles say about the window, what the model assumes — qualifies that
 * pair, so it reads under both rather than competing with either.
 *
 * ## Why authorization is read here and not only on the result page
 *
 * The result page's refusal was correct and arrived after the reader had chosen a range.
 * This step reads the same gate the run will use — `useRunGate` with the model the form
 * builds — and states the decision above the form, so the effort of configuring is never
 * spent on a question that cannot be asked.
 *
 * ## Why the gate is keyed on the model rather than on the four numbers
 *
 * §7.2 compares the *requested model* against the authorised family; the size, the width,
 * the lookback and the fee tier are not inputs to that decision. Keying the read on the
 * numbers would re-classify on every keystroke and could not change the answer. That is
 * also why the gate is available while the form is still incomplete.
 *
 * ## Why the view control changes nothing honesty-critical
 *
 * Basic shows the bounds, the window, the provenance *kinds* and every disclosure line.
 * Advanced adds the explanatory sentence under each source. A caveat behind a toggle is a
 * caveat the reader will not meet, so nothing that changes what a number means is
 * Advanced-only.
 *
 * ## Why a live subject passes its own control and panels
 *
 * The committed step ends in a link to a receipted run. A live step ends in an estimate that
 * lives in the page's state, so `LiveConfiguratorForm` supplies both the control and the card
 * below the columns. The optional props keep this render a pure function of its inputs, and a
 * committed caller cannot acquire either slot by accident.
 */
import { useState } from "react";

import { AuthorizationPanel } from "./AuthorizationPanel.js";
import { ConfigureHeader } from "./ConfigureHeader.js";
import { LiveDiagnosis } from "./LiveDiagnosis.js";
import { PoolBar } from "./PoolBar.js";
import { ReviewSection } from "./ReviewSection.js";
import { SizingColumns } from "./SizingColumns.js";
import { modelFor } from "./param-fields.js";
import { reviewData } from "./review-data.js";
import { subjectOfSnapshot } from "./sizing-subject.js";
import { useSimulationParams } from "./useSimulationParams.js";
import { capabilityFromGate, researchOnlyCapability } from "../../state/capability.js";
import { prefillFeeTier } from "../../state/fee-prefill.js";
import { useRunGate } from "../../state/run-gate.js";
import { DEFAULT_LOOKBACK_DAYS, DEFAULT_SIZE_USD } from "../position/position-defaults.js";
import type { ReactNode } from "react";
import type { Capability } from "../../state/capability.js";
import type { GateState } from "../../state/run-gate.js";
import type { ReviewData } from "./review-data.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { SizingSubject } from "./sizing-subject.js";
import type { ViewMode } from "../../components/ViewToggle.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function ConfiguratorForm({
  snapshot,
  date,
}: {
  readonly snapshot: Snapshot;
  /** `YYYY-MM-DD`, resolved by the loader. Never re-derived from `fetchedAt`. */
  readonly date: string;
}) {
  const [mode, setMode] = useState<ViewMode>("basic");
  const step = useConfigureStep(snapshot, date);

  return (
    <ConfigureStepView
      subject={step.subject}
      mode={mode}
      onChange={setMode}
      form={step.form}
      gate={step.gate}
      review={step.review}
    />
  );
}

/**
 * The step's render, as a pure function of its three derived values.
 *
 * ## Why this is separated from the hooks
 *
 * `useRunGate` reads evidence over `fetch`, so a static render only ever sees its `loading`
 * state — which is exactly right for the first paint, and exactly useless for asserting what
 * the screen says *after* the decision arrives. Before B-4 was fixed the Run link rendered
 * during the read, so a test could reach it by accident; now that the control is correctly
 * absent until the gate resolves, the resolved screen has to be renderable from a gate the
 * test supplies. Splitting the render from the hooks is what makes that possible without
 * giving `ConfiguratorForm` a test-only prop that production would have to carry.
 *
 * ## Why it takes a subject rather than a snapshot
 *
 * Everything below the head needs the same eight values from whichever source produced them, and
 * the words that describe the resolution of its candles. A snapshot is one source; a live response
 * is the other. Taking the subject means neither branch can reach for a field the other does not
 * have.
 */
export function ConfigureStepView({
  subject,
  mode,
  onChange,
  form,
  gate,
  review,
  runControl,
  afterColumns,
}: {
  readonly subject: SizingSubject;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
  readonly form: SimulationParamsState;
  readonly gate: GateState;
  readonly review: ReviewData;
  /** The live path's estimate control; the committed path leaves this undefined. */
  readonly runControl?: ReactNode;
  /** The live estimate card, rendered between the columns and the review sections. */
  readonly afterColumns?: ReactNode;
}) {
  return (
    <section className="configurator">
      <ConfigureHeader subject={subject} mode={mode} onChange={onChange} />
      <PoolBar subject={subject} capability={capabilityOf(gate)} />
      <GatePanel gate={gate} />
      <LiveDiagnosis subject={subject} />
      <SizingColumns
        subject={subject} form={form} gate={gate} review={review}
        runControl={runControl}
      />
      {afterColumns}
      <ReviewSection
        form={form} subject={subject} review={review}
        detail={mode === "advanced" ? "evidence" : "verdict"}
      />
    </section>
  );
}

/** The authorization panel's three gate states, resolved in one place. */
function GatePanel({ gate }: { readonly gate: GateState }) {
  return (
    <AuthorizationPanel
      gate={gate.status === "ready" ? gate.gate : null}
      unavailable={gate.status === "unavailable" ? gate.message : null}
      refusal={gate.status === "refused" ? gate.reason : null}
    />
  );
}

/**
 * The capability the gate resolved, or `null` while it is still being read.
 *
 * ## Why the bar takes this and not a state string
 *
 * `CapabilityStatus` words the five-capability vocabulary, and a caller that passed
 * `gate.status === "ready" ? ... : ...` would have to invent a capability for the two states that
 * have no decision. `null` is that absence, and the bar prints the question rather than a verdict.
 *
 * ## Why `refused` is `research-only` with no rule
 *
 * The chip above the form must state what the pool is: readable market data and not evidence,
 * which is exactly `research-only`, and the rule is `null` because no rule fired — see
 * `researchOnlyCapability`. The live path still offers an estimate, but an estimate is not a
 * capability the classifier can grant.
 */
function capabilityOf(gate: GateState): Capability | null {
  if (gate.status === "ready") return capabilityFromGate(gate.gate);
  if (gate.status === "refused") return researchOnlyCapability(gate.reason);
  return null;
}

/**
 * The three values the step derives from one snapshot: the form's state, the gate and the
 * review.
 *
 * A hook rather than three calls in the component, because they are one decision about one
 * file: the form reads the snapshot's type and fee, the gate reads its type, and the review
 * reads its candles. Keeping them together means a future caller cannot build a form from
 * one snapshot and gate it against another.
 *
 * ## Why the date is passed in rather than read from the snapshot
 *
 * The gate is now the **server's** decision, and the server addresses a snapshot by the date
 * its directory is named after. `snapshot.fetchedAt` is an ISO instant, and deriving a day
 * from it agrees with the directory only while the stored offset is `Z`. The loader already
 * resolved the day; this function uses that value rather than re-deriving one.
 */
export function useConfigureStep(snapshot: Snapshot, date: string) {
  const subject = subjectOfSnapshot(snapshot, date);
  const form = useSimulationParams({
    poolType: snapshot.pool.type,
    feeTier: prefillFeeTier(snapshot),
    defaultLookbackDays: Math.min(DEFAULT_LOOKBACK_DAYS, snapshot.series.day.length),
    defaultSizeUsd: DEFAULT_SIZE_USD,
    words: subject.words,
  });
  const gate = useRunGate(snapshot, date, { model: modelFor(snapshot.pool.type) });
  const review = reviewData(form, snapshot);

  return { form, gate, review, subject };
}
