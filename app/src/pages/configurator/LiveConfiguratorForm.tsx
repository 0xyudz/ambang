/**
 * The sizing step over a live CoinGecko reading, including the live estimate.
 *
 * ## Why this is separate from the committed form
 *
 * The committed path has a file to classify: it asks the server, and the server reads the
 * registry. A live reading has no file and no registry entry, so there is nothing to ask — the
 * authorization is a refusal decided here. The committed path's hook shape, fee pre-fill and
 * `useRunGate` read are therefore untouched, and the live path cannot accidentally acquire a
 * gate that pretends a check ran.
 *
 * ## Why the estimate lives in this component's state
 *
 * The estimate has no URL to be addressed by: it is computed from the record already on the
 * page and dies with the tab. Holding it here means the control below the form and the card
 * under the columns are one state, so a click cannot produce a card that belongs to a
 * different set of inputs.
 *
 * ## Why the fee field runs the same chain as the committed path
 *
 * It opened empty here at first, on the reasoning that a live reading has no venue table entry
 * for a pool whose mechanism is unknown. That was wrong in a way the screen showed: PumpSwap
 * *is* in the venue table, so the field printed "no typical tier recorded for this venue" — a
 * false sentence about a venue that has one. `livePrefillFeeTier` reads what the API published
 * and falls through to the same venue table `prefillFeeTier` uses, and every screen that
 * prints the result names it as an estimate.
 */
import { useState } from "react";

import { ConfigureStepView } from "./ConfiguratorForm.js";
import { LiveEstimate } from "./LiveEstimate.js";
import { LiveRunControl, useLiveEstimate } from "./LiveRunControl.js";
import { fieldBounds } from "./param-fields.js";
import { reviewDataOf } from "./review-data.js";
import { subjectOfLive } from "./sizing-subject.js";
import { useSimulationParams } from "./useSimulationParams.js";
import { livePrefillFeeTier } from "../../state/fee-prefill.js";
import { LIVE_REASON } from "../discover/LivePoolCard.js";
import { DEFAULT_LOOKBACK_DAYS, DEFAULT_SIZE_USD } from "../position/position-defaults.js";
import type { GateState } from "../../state/run-gate.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { ViewMode } from "../../components/ViewToggle.js";

export function LiveConfiguratorForm({ record }: { readonly record: MarketPoolRecord }) {
  const [mode, setMode] = useState<ViewMode>("basic");
  const step = useLiveConfigureStep(record);
  const estimate = useLiveEstimate(record, step.form);

  return (
    <ConfigureStepView
      subject={step.subject}
      mode={mode}
      onChange={setMode}
      form={step.form}
      gate={step.gate}
      review={step.review}
      runControl={
        <LiveRunControl
          form={step.form}
          hasResult={estimate.state.status === "done"}
          onRun={estimate.run}
        />
      }
      afterColumns={
        estimate.state.status === "done" ? (
          <LiveEstimate
            record={record}
            params={estimate.state.params}
            outcome={estimate.state.outcome}
            feeTier={step.form.feeTierDraft}
          />
        ) : null
      }
    />
  );
}

/** The refusal a live reading carries: no snapshot, no registry entry, nothing to classify. */
const LIVE_GATE: GateState = { status: "refused", reason: LIVE_REASON };

/**
 * The live form's three derived values.
 *
 * ## Why the lookback default is clamped to the field's floor
 *
 * A live response can carry fifteen hourly candles. Defaulting the lookback to the series
 * length would open the form on a value the clamp rejects, so the reader's first screen would
 * be an error they did not cause. The default is therefore the series length bounded by the
 * field's own minimum, and the lookback presets state the depth the response actually holds.
 *
 * ## Why the gate is a constant
 *
 * It is the same sentence on every live pool, because it is a fact about the source rather
 * than about the pool. Reading it from a hook would imply a request was made.
 */
function useLiveConfigureStep(record: MarketPoolRecord) {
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
