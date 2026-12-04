/**
 * Running one simulation in the browser, from a committed snapshot.
 *
 * ## The order is the evidence chain, and the page cannot reorder it
 *
 * Fetch the snapshot, prove it matches its own `canonicalHash`, simulate, build
 * the receipt. `runSimulation` owns that order and refuses a tampered file, so
 * this hook does not simulate anything itself — it supplies the five dependencies
 * the use case asks for and turns the outcome into render states.
 *
 * The hasher is `core/hash/sha256.ts`, the pure-TS implementation. It has to be
 * the same function `scripts/verify.mjs` uses on a judge's machine, or the hash
 * on screen would be a number nobody could reproduce. The Node adapter imports
 * `node:crypto` and cannot run here; `crypto.subtle` is asynchronous and `Hasher`
 * is synchronous by design. `tests/unit/hash/sha256.test.ts` compares the two
 * implementations against `node:crypto` at the padding boundaries.
 *
 * ## Why the snapshot is fetched here and then read synchronously
 *
 * `RunSimulationDeps.readSnapshot` is synchronous, because the engine and the use
 * case are synchronous and a Promise inside them would spread. The browser's data
 * source is `fetch`. So the snapshot is awaited once, and the synchronous reader
 * the use case is given returns that same object. The use case still calls it, so
 * there is one code path rather than a browser special case.
 *
 * ## Every failure is a message, never a zero
 *
 * A stale link, a missing file, a tampered hash and a refused parameter all end up
 * as `status: "error"` with a sentence. A card rendered from zeros would look
 * like a measured result that happened to be terrible.
 */
import { useEffect, useRef, useState } from "react";

import { runSimulation } from "../../../../application/run-simulation.js";
import { computeResolutionGap } from "../../../../application/compute-resolution-gap.js";
import { diagnosePosition } from "../../../../application/diagnose-position.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import { sha256 } from "../../../../core/hash/sha256.js";
import type { PositionDiagnosis } from "../../../../core/types/diagnosis.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { loadSnapshot } from "../../state/snapshot-store.js";

export type SimulationRun =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly output: SimulateOutput;
      readonly receipt: Receipt;
      readonly snapshot: Snapshot;
      readonly params: SimParams;
      /** The hourly comparison, or the reason it could not be made. */
      readonly resolution: ResolutionGapOutcome;
      /** The audit of the score, or `null` when it could not be computed. */
      readonly diagnosis: PositionDiagnosis | null;
    }
  | { readonly status: "error"; readonly message: string };

/** What the page has to know to ask the question at all. */
export type RunRequest = {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
};

export function useRunSimulation(request: RunRequest | null): SimulationRun {
  const [run, setRun] = useState<SimulationRun>({ status: "loading" });

  // The effect is keyed on the serialized request: a new link is a new question
  // even when it names the same pool and date, and object identity would re-run
  // the simulation on every render. The ref carries the value for the effect so
  // the dependency list can stay a single string.
  const key = request === null ? null : JSON.stringify(request);
  const latest = useRef(request);
  latest.current = request;

  useEffect(() => {
    const current = latest.current;
    if (key === null || current === null) {
      setRun({
        status: "error",
        message: "This link does not carry a complete set of parameters, so there is nothing to run.",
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
    const snapshot = await loadSnapshot(request.pool, request.date);

    const result = await runSimulation(
      {
        // The snapshot is already in memory; the use case still reads it through
        // this port, so the browser and the CLI share one code path.
        readSnapshot: () => snapshot,
        hasher: sha256,
        now: () => new Date().toISOString(),
        newId: () => crypto.randomUUID(),
        engineVersion: APP_CONFIG.version,
        config: APP_CONFIG,
      },
      request,
    );

    return {
      status: "ready",
      output: result.output,
      receipt: result.receipt,
      snapshot: result.snapshot,
      params: request.params,
      resolution: resolutionFor(result.snapshot, request.params),
      diagnosis: diagnosisFor(result.output, result.snapshot),
    };
  } catch (error) {
    return { status: "error", message: describe(error) };
  }
}

/**
 * The hourly comparison, computed beside the run rather than inside it.
 *
 * `runSimulation` is the evidence chain — read, verify the hash, simulate, build
 * the receipt — and the gap is deliberately not part of it. Adding a second series
 * to the receipt's inputs would move `resultHash` for every stored receipt, so the
 * gap is computed here from the same snapshot and the receipt keeps hashing exactly
 * what it hashed before.
 *
 * A refusal is a value, not a throw: no hourly series, a window too short and two
 * series that disagree are all ordinary. The one thing this function will not do is
 * let a defect in the gap code replace a card whose own numbers are correct.
 */
function resolutionFor(snapshot: Snapshot, params: SimParams): ResolutionGapOutcome {
  try {
    return computeResolutionGap({
      snapshot,
      params,
      config: APP_CONFIG,
      now: snapshot.fetchedAt,
    });
  } catch {
    return { kind: "unavailable", reason: "computation-failed" };
  }
}

/**
 * A `RangeError` from a clamp and a failed fetch read very differently to a user,
 * and both are worth showing verbatim: the first names the bound, the second names
 * the file. Only a non-`Error` needs a wrapper.
 */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * The score audit, computed beside the run rather than inside it.
 *
 * `HealthResult` is hashed into `resultHash`, so an audit that lived inside the
 * engine would move every receipt ever issued. It is computed here from the run's own
 * output and the same window, which keeps the receipt hashing exactly what it hashed
 * before.
 *
 * The window is re-sliced from the snapshot rather than carried on the output: the
 * output records `daysSimulated` and `interval`, and `daysSimulated` is a candle
 * count, so slicing the last N candles is the same window the engine saw.
 *
 * `null` rather than a throw. A defect in the audit must not replace a card whose own
 * numbers are correct, and the panel has a sentence for exactly this state.
 */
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
