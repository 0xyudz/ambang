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
 * ## Why there are two forms rather than one with a nullable snapshot
 *
 * The committed path has a file to classify: it asks the server, and the server reads the
 * registry. A live CoinGecko reading has no file and no registry entry, so there is nothing to
 * ask — the answer is a refusal with no rule behind it, decided here and not by a service. Keeping
 * the two entry points separate means the committed path's hook shape, its fee pre-fill and its
 * `useRunGate` read are untouched, and the live path cannot accidentally acquire a fee the venue
 * table invented or a gate that pretends a check ran.
 */
import { useState } from "react";

import { AuthorizationPanel } from "./AuthorizationPanel.js";
import { ConfigureHeader } from "./ConfigureHeader.js";
import { LiveDiagnosis } from "./LiveDiagnosis.js";
import { PoolBar } from "./PoolBar.js";
import { ReviewSection } from "./ReviewSection.js";
import { SizingColumns } from "./SizingColumns.js";
import { fieldBounds, modelFor } from "./param-fields.js";
import { reviewData, reviewDataOf } from "./review-data.js";
import { subjectOfLive, subjectOfSnapshot } from "./sizing-subject.js";
import { useSimulationParams } from "./useSimulationParams.js";
import { capabilityFromGate, researchOnlyCapability } from "../../state/capability.js";
import { prefillFeeTier, livePrefillFeeTier } from "../../state/fee-prefill.js";
import { useRunGate } from "../../state/run-gate.js";
import { LIVE_REASON } from "../discover/LivePoolCard.js";
import { DEFAULT_LOOKBACK_DAYS, DEFAULT_SIZE_USD } from "../position/position-defaults.js";
import type { Capability } from "../../state/capability.js";
import type { GateState } from "../../state/run-gate.js";
import type { ReviewData } from "./review-data.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { SizingSubject } from "./sizing-subject.js";
import type { ViewMode } from "../../components/ViewToggle.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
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
 * The same step over a live CoinGecko reading.
 *
 * ## Why this exists
 *
 * A reader who finds a pool on Discover and clicks through to size it must reach a real form, not
 * the "could not load the snapshot" error that used to be the answer for every pool outside
 * `data/index.json`. The catalogue is a temporary copy of what CoinGecko serves; making it a
 * precondition of the sizing screen was the bug.
 *
 * ## Why the fee field runs the same chain as the committed path
 *
 * It opened empty here at first, on the reasoning that a live reading has no venue table entry for
 * a pool whose mechanism is unknown. That was wrong in a way the screen showed: PumpSwap *is* in
 * the venue table, so the field printed "no typical tier recorded for this venue" — a false
 * sentence about a venue that has one. The catalogue is a temporary copy of what CoinGecko serves,
 * so the same pool must show the same fee either way. `livePrefillFeeTier` reads what the API
 * published and falls through to the same venue table `prefillFeeTier` uses, and every screen that
 * prints the result names it as an estimate.
 *
 * ## Why the gate is a refusal rather than a request
 *
 * There is nothing to ask the server about. A live reading has no committed snapshot and no
 * registry entry, so `useRunGate` would be asking about a file that does not exist. The refusal is
 * therefore decided here, carries no rule id, and is the same sentence the Discover card prints.
 */
export function LiveConfiguratorForm({ record }: { readonly record: MarketPoolRecord }) {
  const [mode, setMode] = useState<ViewMode>("basic");
  const step = useLiveConfigureStep(record);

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
}: {
  readonly subject: SizingSubject;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
  readonly form: SimulationParamsState;
  readonly gate: GateState;
  readonly review: ReviewData;
}) {
  return (
    <section className="configurator">
      <ConfigureHeader subject={subject} mode={mode} onChange={onChange} />
      <PoolBar subject={subject} capability={capabilityOf(gate)} />
      <AuthorizationPanel
        gate={gate.status === "ready" ? gate.gate : null}
        unavailable={gate.status === "unavailable" ? gate.message : null}
        refusal={gate.status === "refused" ? gate.reason : null}
      />
      <LiveDiagnosis subject={subject} />
      <SizingColumns subject={subject} form={form} gate={gate} review={review} />
      <ReviewSection
        form={form}
        subject={subject}
        review={review}
        detail={mode === "advanced" ? "evidence" : "verdict"}
      />
    </section>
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
 * The chip above the form and the withheld control below it must state one decision. A live
 * reading is readable market data and not evidence, which is exactly `research-only`, and the
 * rule is `null` because no rule fired — see `researchOnlyCapability`.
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

/** The refusal a live reading carries: no snapshot, no registry entry, nothing to classify. */
const LIVE_GATE: GateState = { status: "refused", reason: LIVE_REASON };

/**
 * The same three values for a live reading.
 *
 * ## Why the lookback default is clamped to the field's floor
 *
 * A live response can carry fifteen hourly candles. Defaulting the lookback to the series length
 * would open the form on a value the clamp rejects, so the reader's first screen would be an error
 * they did not cause. The default is therefore the series length bounded by the field's own
 * minimum, and the lookback presets state the depth the response actually holds.
 *
 * ## Why the gate is a constant
 *
 * It is the same sentence on every live pool, because it is a fact about the source rather than
 * about the pool. Reading it from a hook would imply a request was made.
 */
export function useLiveConfigureStep(record: MarketPoolRecord) {
  const subject = subjectOfLive(record);
  const floor = fieldBounds("lookbackDays").min;
  const dex = record.dex.present ? record.dex.value : null;
  const form = useSimulationParams({
    poolType: "unknown",
    feeTier: livePrefillFeeTier(record.poolFeePercentage, dex),
    defaultLookbackDays: Math.max(floor, Math.min(DEFAULT_LOOKBACK_DAYS, subject.candles.length)),
    defaultSizeUsd: DEFAULT_SIZE_USD,
    words: subject.words,
  });
  const review = reviewDataOf(form, subject);

  return { form, gate: LIVE_GATE, review, subject };
}
