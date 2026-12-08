/**
 * The browser's authorization decision: one function, one hook, one policy.
 *
 * ## Why the pages do not each call `gateRun`
 *
 * Four screens now need to know whether a pool may be simulated: the result page, the
 * stability grid, the rolling distribution and the judge lab. If each built the
 * `gateRun` input itself, each would decide for itself what `asOf` is, what
 * `snapshotType` is, and which `params` to compare — and the four could disagree
 * about whether the same pool is authorized. They are all one call to this function,
 * so there is one answer.
 *
 * ## Why `asOf` is read here and only here
 *
 * Phase 3.12 H5: the instant must come from the trusted application boundary, never
 * from a link or a request body. This module is that boundary in the browser, so it
 * is where `new Date()` is allowed to appear. `core/` is forbidden from reading a
 * clock, and every page passes the value this hook produced.
 *
 * ## Why the evidence is fetched once and shared
 *
 * The registry is a small committed file and the artifact set is fixed per deployment.
 * Fetching it per screen would re-download it on every navigation and, worse, allow
 * two screens to classify against two different reads of the same file. The promise is
 * cached at module scope so a second caller awaits the first read.
 */
import { gateRun } from "../../../application/gate-run.js";
import type { GateEvidence } from "../../../application/gate-run.js";
import { sha256 } from "../../../core/hash/sha256.js";
import type { RunGate } from "../../../core/types/authorization.js";
import type { Snapshot } from "../../../core/types/snapshot.js";
import { loadEvidence } from "./registry-source.js";
import { useEffect, useState } from "react";

/**
 * The gate for one run, computed from committed evidence.
 *
 * ## Why the third parameter is a model and not a `SimParams`
 *
 * §7.2 compares the *requested* model against the authorised family, and that one field
 * is the only part of `SimParams` the decision reads. Taking the whole object would force
 * the Planner's configure step to invent four numbers it does not have yet — the form is
 * still being filled in — in order to ask a question that depends on none of them. So the
 * parameter is the single field, and `SimParams` satisfies it structurally, which is why
 * every existing caller passes the params it already has without a cast.
 *
 * `snapshotType` is the snapshot's own `pool.type`, not the request's model: the whole
 * point of the §7.2 comparison is that these two can disagree, and reading the type
 * from the same place the engine reads it is what makes the disagreement visible.
 */
export function gateFor(
  evidence: GateEvidence,
  snapshot: Snapshot,
  /** Only `.model` is read; see above. */
  requested: { readonly model: "cp" | "clmm" },
  asOf: string,
): RunGate {
  return gateRun({
    evidence,
    pool: snapshot.pool.address,
    snapshotType: snapshot.pool.type,
    params: requested,
    asOf,
    hasher: sha256,
  });
}

/**
 * The evidence, read once per page load.
 *
 * The refusal is carried as a value rather than thrown: a deployment with no registry
 * is the ordinary state of this repository (P-1), and `classify` has a rule for it. A
 * throw here would be caught by a page and reported as a bug.
 */
let evidencePromise: Promise<GateEvidence> | null = null;

export function loadGateEvidence(): Promise<GateEvidence> {
  if (evidencePromise !== null) return evidencePromise;

  evidencePromise = loadEvidence().catch(() => ({ registry: null, artifacts: {} }));

  return evidencePromise;
}

/** The trusted instant, read at the boundary. The only clock read in the app. */
export function trustedNow(): string {
  return new Date().toISOString();
}

/** Test-only: forget the cached read, so a case can supply its own evidence. */
export function resetEvidenceCache(): void {
  evidencePromise = null;
}

/** The gate, or `null` while the evidence is still being read. */
export type GateState = { readonly status: "loading" } | { readonly status: "ready"; readonly gate: RunGate };

/**
 * The gate for one snapshot and one requested model, read once per mount.
 *
 * ## Why a hook rather than a call at the top of each page
 *
 * The evidence read is asynchronous, and a page cannot render "not yet known" as
 * "refused" — those are different screens. A hook gives the page three states to render
 * (`loading`, a refusal, a grid) without a `try` and without a boolean that could be
 * confused for a decision.
 *
 * ## Why `requested` is `{ model }` rather than `SimParams`
 *
 * Same reason as `gateFor`: the Planner's configure step asks this question while the
 * form is still incomplete, so the four numbers do not exist yet and the decision does
 * not read them. A `SimParams` satisfies the parameter structurally, so the result,
 * stability and rolling screens pass what they already hold.
 *
 * ## Why the answer is not recomputed when the component re-renders
 *
 * `params` is a fresh object on every render of most pages, so depending on it would
 * re-classify on every keystroke. The dependency is the *value* that can change the
 * answer — the pool address, the model and the snapshot type — because those are the
 * three inputs §7.2 compares.
 */
export function useRunGate(snapshot: Snapshot, requested: { readonly model: "cp" | "clmm" }): GateState {
  const [state, setState] = useState<GateState>({ status: "loading" });

  const pool = snapshot.pool.address;
  const type = snapshot.pool.type;
  const model = requested.model;

  useEffect(() => {
    let cancelled = false;

    void loadGateEvidence().then((evidence) => {
      if (cancelled) return;
      setState({ status: "ready", gate: gateFor(evidence, snapshot, { model }, trustedNow()) });
    });

    return () => {
      cancelled = true;
    };
    // `snapshot` and `requested` are deliberately absent from the dependency list: they are
    // new objects each render, and the three scalars above are the only fields `gateFor`
    // reads that can change the answer. Depending on the objects would re-classify on
    // every keystroke. No `eslint-disable` is needed because this project does not
    // configure `react-hooks/exhaustive-deps` — the reasoning is recorded here instead of
    // suppressed, so a reader sees why rather than a disabled line.
  }, [pool, type, model]);

  return state;
}
