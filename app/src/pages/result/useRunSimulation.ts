/**
 * Running one simulation, by asking the trusted boundary.
 *
 * ## What changed, and why it matters
 *
 * This hook used to call `runSimulation` itself: it fetched the snapshot, read the
 * registry, computed the gate, ran the engine and minted the receipt. Every line
 * of that was correct, and all of it ran in the browser — so the browser was the
 * authority, and a modified client could mint an authorized-looking receipt
 * without any of it happening.
 *
 * It now posts a request to `application/simulation-api/` through
 * `simulation-client.ts` and renders what comes back. It cannot mint a receipt,
 * and an architecture check keeps it that way.
 *
 * ## Why there is no longer a preflight refusal
 *
 * There used to be one: this hook classified against the raw committed registry and returned
 * its own sentence when that classification refused. But the server classifies against the
 * registry **after** merging the deployment's policies, and the freshness policy is never
 * committed. So the preflight refused R36 for every pool while the server would have
 * authorized, and a correctly configured deployment could not run anything. A screen that
 * decides before asking is a screen that can be wrong about the answer it never heard.
 *
 * The run route is the authority, and its refusal is the sentence this screen prints. A
 * refusal that reaches the reader therefore names the rule the server actually applied, from
 * the evidence the server actually read.
 *
 * ## Why the resolution gap and the diagnosis are still computed here
 *
 * Neither is part of the evidence chain. `computeResolutionGap` compares two
 * resolutions of the same snapshot and `diagnosePosition` audits the score; both
 * are pure functions over the run's own output. Adding them to the receipt's
 * inputs would move `resultHash` for every stored receipt, so they stay beside it,
 * and each returns a value rather than throwing — a defect in a panel must never
 * replace a card whose own numbers are correct.
 */
import { useEffect, useRef, useState } from "react";

import { computeResolutionGap } from "../../../../application/compute-resolution-gap.js";
import { diagnosePosition } from "../../../../application/diagnose-position.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import type { PositionDiagnosis } from "../../../../core/types/diagnosis.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { refusedGate } from "../../state/refusal-message.js";
import { requestRun } from "../../state/simulation-client.js";
import type { RefusedGate } from "../../state/refusal-message.js";
import type { RunFailureKind, RunRequest } from "../../state/simulation-client.js";

export type { RunRequest } from "../../state/simulation-client.js";

export type SimulationRun =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly output: SimulateOutput;
      readonly receipt: Receipt;
      readonly snapshot: Snapshot;
      readonly params: SimParams;
      /**
       * The decision the run was actually issued under.
       *
       * Rebuilt from the receipt's own authorization, which the server computed,
       * rather than from the gate this page computed before asking. The panels
       * below inherit this value, so a panel cannot sit under a decision the card
       * did not run with.
       */
      readonly gate: RunGate;
      readonly resolution: ResolutionGapOutcome;
      readonly diagnosis: PositionDiagnosis | null;
    }
  | {
      readonly status: "error";
      /**
       * The failure's own sentence, unreworded.
       *
       * When `gate` is present this is the server's refusal as it arrived; the refusal block
       * renders `refusalMessage(gate)` instead, so the slug is never the sentence a reader
       * sees. It is kept because a non-authorization failure (an outage, a bad link) has no
       * gate and this is the only thing that describes it.
       */
      readonly message: string;
      /** What kind of failure this was, so the screen can word it correctly. */
      readonly kind: RunFailureKind | "link";
      /**
       * The refusal as a gate, when the server refused *the pool*.
       *
       * `null` for every other failure: an outage is not a verdict, and a rule id invented
       * for one would claim a classification that never ran.
       */
      readonly gate: RefusedGate | null;
    };

export function useRunSimulation(request: RunRequest | null): SimulationRun {
  const [run, setRun] = useState<SimulationRun>({ status: "loading" });

  // Keyed on the serialized request: a new link is a new question even when it
  // names the same pool and date, and object identity would re-run the simulation
  // on every render.
  const key = request === null ? null : JSON.stringify(request);
  const latest = useRef(request);
  latest.current = request;

  useEffect(() => {
    const current = latest.current;
    if (key === null || current === null) {
      setRun({
        status: "error",
        message: "This link does not carry a complete set of parameters, so there is nothing to run.",
        kind: "link",
        gate: null,
      });
      return;
    }

    let cancelled = false;
    setRun({ status: "loading" });

    void execute(current).then((result) => {
      if (!cancelled) setRun(result);
    });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return run;
}

async function execute(request: RunRequest): Promise<SimulationRun> {
  try {
    // No preflight. The run route is the authority, and a second decision here would be a
    // second answer computed from evidence this process does not have — the deployment's
    // merged policies. Asking is the only way to learn what the server will do.
    const outcome = await requestRun(request);
    if (!outcome.ok) {
      return {
        status: "error",
        message: outcome.message,
        kind: outcome.kind,
        gate: refusedGate(outcome.rule, outcome.message),
      };
    }

    const { output, receipt, snapshot } = outcome.run;
    const gate = authorizedGate(receipt);

    return {
      status: "ready",
      output,
      receipt,
      snapshot,
      params: request.params,
      gate,
      resolution: resolutionFor(snapshot, request.params, gate),
      diagnosis: diagnosisFor(output, snapshot),
    };
  } catch (error) {
    return { status: "error", message: describe(error), kind: "unavailable", gate: null };
  }
}

/**
 * The run's authorization, as a gate.
 *
 * A legacy receipt has no authorization — it was issued before the product made a
 * classification claim — so it cannot produce a gate, and a caller that needs one
 * is told so rather than handed an invented one.
 */
function authorizedGate(receipt: Receipt): RunGate {
  if (!("authorization" in receipt)) {
    throw new Error(
      "This run produced a legacy receipt, which carries no authorization, so its panels " +
        "cannot inherit a decision.",
    );
  }

  return { ok: true, authorization: receipt.authorization };
}

function resolutionFor(snapshot: Snapshot, params: SimParams, gate: RunGate): ResolutionGapOutcome {
  try {
    return computeResolutionGap({
      snapshot,
      params,
      config: APP_CONFIG,
      now: snapshot.fetchedAt,
      gate,
    });
  } catch {
    return { kind: "unavailable", reason: "computation-failed" };
  }
}

function diagnosisFor(output: SimulateOutput, snapshot: Snapshot): PositionDiagnosis | null {
  try {
    return diagnosePosition({
      output,
      candles: snapshot.series.day.slice(-output.summary.daysSimulated),
      config: APP_CONFIG,
    });
  } catch {
    return null;
  }
}

/** A refusal sentence and a thrown error read very differently to a reader. */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message;

  return String(error);
}
