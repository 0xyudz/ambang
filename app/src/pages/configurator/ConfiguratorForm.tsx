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
 */
import { useState } from "react";

import { AuthorizationPanel } from "./AuthorizationPanel.js";
import { BoundsPreview } from "./BoundsPreview.js";
import { ConfigureHeader } from "./ConfigureHeader.js";
import { InputColumn } from "./InputColumn.js";
import { ReviewSection } from "./ReviewSection.js";
import { RunButton } from "./RunButton.js";
import { modelFor } from "./param-fields.js";
import { reviewData } from "./review-data.js";
import { useSimulationParams } from "./useSimulationParams.js";
import { prefillFeeTier } from "../../state/fee-prefill.js";
import { useRunGate } from "../../state/run-gate.js";
import { refusalMessage } from "../../state/refusal-message.js";
import type { GateState } from "../../state/run-gate.js";
import type { ReviewData } from "./review-data.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { ViewMode } from "../../components/ViewToggle.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

const DEFAULT_SIZE_USD = 1000;
const DEFAULT_LOOKBACK_DAYS = 90;

export function ConfiguratorForm({
  snapshot,
  pool,
  date,
}: {
  readonly snapshot: Snapshot;
  readonly pool: string;
  /** `YYYY-MM-DD`, resolved by the loader. Never re-derived from `fetchedAt`. */
  readonly date: string;
}) {
  const [mode, setMode] = useState<ViewMode>("basic");
  const { form, gate, review } = useConfigureStep(snapshot);

  return (
    <section className="configurator">
      <ConfigureHeader snapshot={snapshot} pool={pool} date={date} mode={mode} onChange={setMode} />

      <AuthorizationPanel gate={gate.status === "ready" ? gate.gate : null} />

      <div className="configurator__grid">
        <InputColumn form={form} candles={snapshot.series.day} tvlUsd={readTvl(snapshot)} />
        <Consequence form={form} gate={gate} preview={review.bounds} pool={pool} date={date} />
      </div>

      <ReviewSection
        form={form}
        snapshot={snapshot}
        review={review}
        detail={mode === "advanced" ? "evidence" : "verdict"}
      />
    </section>
  );
}

/**
 * The three values the step derives from one snapshot: the form's state, the gate and the
 * review.
 *
 * A hook rather than three calls in the component, because they are one decision about one
 * file: the form reads the snapshot's type and fee, the gate reads its type, and the review
 * reads its candles. Keeping them together means a future caller cannot build a form from
 * one snapshot and gate it against another.
 */
function useConfigureStep(snapshot: Snapshot) {
  const form = useSimulationParams({
    poolType: snapshot.pool.type,
    feeTier: prefillFeeTier(snapshot),
    defaultLookbackDays: Math.min(DEFAULT_LOOKBACK_DAYS, snapshot.series.day.length),
    defaultSizeUsd: DEFAULT_SIZE_USD,
  });
  const gate = useRunGate(snapshot, { model: modelFor(snapshot.pool.type) });
  const review = reviewData(form, snapshot);

  return { form, gate, review };
}

/**
 * The right-hand column: what the form produces, and the one action it offers.
 *
 * Split out because the form's own render is a sequence of five things a reader reads in
 * order, and the consequence of the form is a different subject — the numbers it implies
 * and whether they may be run. Keeping them in one function made the sequence harder to
 * see than the layout.
 */
function Consequence({
  form,
  gate,
  preview,
  pool,
  date,
}: {
  readonly form: SimulationParamsState;
  readonly gate: GateState;
  readonly preview: ReviewData["bounds"];
  readonly pool: string;
  readonly date: string;
}) {
  return (
    <div className="configurator__preview">
      <h2>Absolute bounds</h2>
      <BoundsPreview preview={preview} />
      <RunButton
        params={form.params}
        blocker={form.blocker}
        refusal={refusalOf(gate)}
        pool={pool}
        date={date}
      />
    </div>
  );
}

/**
 * The refusal sentence, or `null` while the gate is still being read.
 *
 * A gate that has not resolved is not a refusal: withholding the Run button while the
 * evidence loads would flash "not authorized" at every reader for a few hundred
 * milliseconds, which is the one wrong thing this step could say.
 */
function refusalOf(gate: GateState): string | null {
  if (gate.status !== "ready") return null;
  if (gate.gate.ok) return null;
  return refusalMessage(gate.gate);
}

/** `null` when the API's string is not a usable number, so the note says why. */
function readTvl(snapshot: Snapshot): number | null {
  const parsed = Number(snapshot.pool.reserveInUsd);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
