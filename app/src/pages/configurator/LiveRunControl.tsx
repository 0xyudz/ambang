/**
 * The live estimate's action and its state.
 *
 * ## Why this is a separate control from `RunControl`
 *
 * `RunControl` is a link to `#/result`, which loads a committed snapshot and asks the server
 * for an authorization. A live reading has neither, so that link would land on a refusal. This
 * control runs the engine here, over the record the screen already fetched, and holds the
 * result in memory because there is no snapshot to address from a URL.
 *
 * ## Why the button is disabled rather than withheld
 *
 * The form's own blocker is a real "not yet": a missing size or a lookback longer than the
 * series can be fixed by editing a field. That is the one case where a disabled control with
 * the field's message is honest. An engine refusal after the click is rendered below as a
 * sentence; it is not this control's decision.
 *
 * ## Why the note names the missing receipt before the click
 *
 * A reader who has used the committed path expects a run to produce something they can hand
 * to a judge. This one does not, and the difference is stated where the action is offered
 * rather than discovered on the result.
 */
import { useCallback, useState } from "react";

import { liveEstimate } from "../../../../application/live-estimate.js";
import { APP_CONFIG } from "../../state/app-config.js";
import type { LiveEstimateOutcome } from "../../../../application/live-estimate.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulationParamsState } from "./useSimulationParams.js";

export type LiveEstimateState =
  | { readonly status: "idle" }
  | {
      readonly status: "done";
      readonly outcome: LiveEstimateOutcome;
      readonly params: SimParams;
    };

export function useLiveEstimate(record: MarketPoolRecord, form: SimulationParamsState) {
  const [state, setState] = useState<LiveEstimateState>({ status: "idle" });

  const run = useCallback(() => {
    const params = form.params;
    if (params === null) return;

    const outcome = liveEstimate({
      record,
      params,
      config: APP_CONFIG,
      now: new Date().toISOString(),
    });
    setState({ status: "done", outcome, params });
  }, [record, form.params]);

  return { state, run };
}

export function LiveRunControl({
  form,
  hasResult,
  onRun,
}: {
  readonly form: SimulationParamsState;
  readonly hasResult: boolean;
  readonly onRun: () => void;
}) {
  const blocker = form.blocker ?? (form.params === null ? "Fill in every field first." : null);

  return (
    <div className="run">
      <button
        type="button"
        className="run__button"
        disabled={blocker !== null}
        aria-describedby="live-run-reason"
        onClick={onRun}
      >
        {hasResult ? "Run live estimate again" : "Run live estimate"}
      </button>
      <p className="run__reason" id="live-run-reason">
        {blocker ??
          "Computes the position from the live series on this page. It is not a receipt: " +
            "nothing is authorized, stored, or recomputable after this tab closes."}
      </p>
    </div>
  );
}
