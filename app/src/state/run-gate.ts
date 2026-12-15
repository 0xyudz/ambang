/**
 * The browser's view of the server's authorization decision.
 *
 * ## The defect this module used to have
 *
 * It classified locally, from the raw committed `registry.json`. The server classifies from
 * the same file **after** merging the deployment's policies, and the freshness policy in
 * particular is never committed — an operator supplies it through the environment. So the two
 * answers differed for every pool: once an operator configured the policy the server would
 * authorize, and this module would refuse R36 and withhold the Run control forever. No
 * operator setting could fix a screen that had already decided.
 *
 * ## What it does now
 *
 * It asks `POST /api/simulation/authorize` and returns the answer. There is no registry, no
 * classifier and no clock in this module, so there is no second opinion to disagree with the
 * first. The decision it returns is the one the run route will act on, computed by the same
 * `authorizeSimulation` from the same merged evidence.
 *
 * ## Why a failure to ask is a third state and not a refusal
 *
 * `loading`, `ready` and `unavailable` are three different facts. Folding `unavailable` into a
 * refusal is how an outage gets reported as "this pool is not authorized" — a fabricated R36
 * for a service that never answered. So the states are distinct, and every screen renders
 * `unavailable` as a failure of this deployment rather than as a judgement about the pool.
 *
 * ## Why the decision is not cached
 *
 * It is time-dependent: evidence expires, and the gate reads the server's clock. A cached
 * "granted" would outlive the policy it was computed under, so the request is `no-store` and
 * each mount asks again.
 */
import { useEffect, useState } from "react";

import { requestAuthorization } from "./authorization-client.js";
import { loadEvidence } from "./registry-source.js";
import type { GateEvidence } from "../../../application/gate-run.js";
import type { RunGate } from "../../../core/types/authorization.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

/** The model §7.2 compares. The rest of `SimParams` is not read by the decision. */
export type RequestedModel = { readonly model: "cp" | "clmm" };

/**
 * The decision, or why this browser could not obtain one.
 *
 * `unavailable` carries the failure's own sentence and never a rule id: nothing refused the
 * pool, the question did not reach the authority.
 *
 * `refused` is the fourth state and the one the live path uses. It is a refusal with **no rule**
 * behind it, and that absence is the point: the classifier never ran, because there is nothing
 * for it to read — a live CoinGecko reading has no committed snapshot and no registry entry. A
 * `RunGate` refusal would have to name a rule id, and inventing one for a check that cannot run
 * would be a fabricated R-number. So `refused` carries the sentence and nothing else, and the
 * panel that renders it prints no rule and no evidence gap.
 */
export type GateState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly gate: RunGate }
  | { readonly status: "unavailable"; readonly message: string }
  | { readonly status: "refused"; readonly reason: string };

/**
 * What a *server read* can return.
 *
 * `useRunGate` asks a service and therefore cannot produce `refused`: that state exists for a
 * subject no service can be asked about. Narrowing the hook's return type keeps the two screens that
 * call it directly — Stability and Rolling Entry — from having to branch on a state they can never
 * receive, while every component that renders a gate still accepts the whole union.
 */
export type RequestedGateState = Exclude<GateState, { readonly status: "refused" }>;

/**
 * The decision for one pool, date and requested model.
 *
 * The date is a parameter rather than derived from `snapshot.fetchedAt`. A snapshot stores an
 * ISO instant, and the directory it lives in is named by the catalogue's own UTC day; deriving
 * one from the other agrees only while the offset is `Z`, and a disagreement would ask the
 * server about a file that does not exist.
 */
export function useRunGate(
  snapshot: Snapshot,
  date: string,
  requested: RequestedModel,
): RequestedGateState {
  const [state, setState] = useState<RequestedGateState>({ status: "loading" });

  const pool = snapshot.pool.address;
  const model = requested.model;

  useEffect(() => {
    let cancelled = false;

    void requestAuthorization({ pool, date, model }).then((outcome) => {
      if (cancelled) return;

      setState(
        outcome.ok
          ? { status: "ready", gate: outcome.gate }
          : { status: "unavailable", message: outcome.message },
      );
    });

    return () => {
      cancelled = true;
    };
  }, [pool, date, model]);

  return state;
}

/**
 * The committed evidence, for the screens that *describe* it rather than decide from it.
 *
 * Discover, Intelligence and the Planner's focus banner state which evidence exists — how many
 * artifacts, which registry revision, what the classifier would say about a pool whose policy
 * this deployment has not configured. That is a description of committed bytes, not an
 * authorization, and none of those surfaces can send or refuse a simulation request: the Run
 * control and the run route both ask the server.
 *
 * ## Why it is still here
 *
 * Removing it would mean the research surfaces could not say anything about committed evidence
 * at all, which is a capability the product needs and this defect is not about. It is
 * deliberately *not* used by anything that gates a run — see `useRunGate`.
 */
let evidencePromise: Promise<GateEvidence> | null = null;

export function loadGateEvidence(): Promise<GateEvidence> {
  if (evidencePromise !== null) return evidencePromise;

  evidencePromise = loadEvidence().catch(() => ({ registry: null, artifacts: {} }));

  return evidencePromise;
}

/** The trusted instant, read at the boundary. Used by the evidence *descriptions*. */
export function trustedNow(): string {
  return new Date().toISOString();
}

/** Test-only: forget the cached read, so a case can supply its own evidence. */
export function resetEvidenceCache(): void {
  evidencePromise = null;
}
