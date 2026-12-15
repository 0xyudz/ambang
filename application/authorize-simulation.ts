/**
 * The one place a simulation is authorized, shared by the run and the decision route.
 *
 * ## The defect this module exists to close
 *
 * Authorization used to exist twice: `runSimulation` computed it on the server from the
 * registry **after** `applyDeploymentPolicies` merged the operator's freshness policy, and
 * the browser computed it again from the raw committed `registry.json`, which never carries
 * that policy. The two therefore answered differently, and the browser's answer — R36, every
 * pool — refused the request before it was sent. An operator who configured the policy
 * correctly got a server that would authorize and a screen that never asked.
 *
 * The fix is not to teach the browser the policy. It is to make the server's decision the
 * only decision: this function reads the snapshot, verifies it, verifies the deployment's
 * trust anchor and cluster, and classifies against the **merged** evidence. `runSimulation`
 * calls it and then simulates; `handleAuthorization` calls it and returns the decision
 * without simulating. One code path, so the screen and the run cannot disagree.
 *
 * ## Why a refusal is a value here and an exception in the run
 *
 * A decision route has to *report* a refusal, so a refusal is data. The run use case has to
 * *stop*, so it converts the same value into `SimulationRefused`. Keeping the conversion at
 * that one call site means the two routes share every rule and differ only in what they do
 * with the answer — which is exactly the property the defect was missing.
 *
 * ## Why the snapshot is read here and not by the caller
 *
 * §7.2 compares the requested model against the *snapshot's* own `pool.type`. A caller that
 * supplied the type could ask "may I run clmm" while the file says `cp`, and the comparison
 * would be about a claim rather than about the bytes. Reading the file here means the answer
 * is about the snapshot the run will actually use.
 *
 * ## Why R49 and R50 are inside this function
 *
 * They are part of authorization, not a separate courtesy. A decision route that skipped
 * them would tell the browser "granted" for a registry no operator key signed, and the run
 * would then refuse at R49 — reintroducing exactly the divergence this module removes. So
 * the trust anchor and the measured genesis are checked here, before any classification is
 * computed, and the decision route reports them like any other refusal.
 */
import { digestWith } from "../core/hash/digest.js";
import { snapshotHashPayload } from "../core/hash/snapshot-payload.js";
import { isRecord } from "../core/registry/guards.js";
import { gateRun } from "./gate-run.js";
import { SimulationRefused } from "./simulation-refused.js";
import { assertPoolBinding } from "./simulation-refusals.js";
import { verifyRegistryTrust } from "./verify-registry-trust.js";
import { verifyRuntimeGenesis } from "./verify-runtime-genesis.js";
import type { GateEvidence } from "./gate-run.js";
import type { TrustConfig } from "./verify-registry-trust.js";
import type { GenesisReader } from "./verify-runtime-genesis.js";
import type { Cluster } from "../adapters/solana/rpc-target.js";
import type { RunGate } from "../core/types/authorization.js";
import type { Hasher } from "../core/hash/digest.js";
import type { Snapshot } from "../core/types/snapshot.js";

/**
 * The request both routes authorize: a pool, a date, and the parameters asked about.
 *
 * `params` is `unknown` rather than `SimParams` because the two routes carry different
 * amounts of it. A run carries all eight numbers; the decision route answers "may this pool
 * be simulated with this model", which is the only field §7.2 reads. Widening the type here
 * means the decision route cannot smuggle in a value the run would not have — the narrowing
 * happens once, inside `gateRun`, which reads `.model` and nothing else.
 */
export type AuthorizeRequest = {
  readonly pool: string;
  readonly date: string;
  readonly params: unknown;
};

/**
 * Everything authorization needs, and nothing that only the run needs.
 *
 * `runSimulation` extends this with the id source, the engine version and the config; the
 * decision route supplies exactly this. Splitting the type is what makes "the decision route
 * cannot mint a receipt" a fact about the signature rather than a convention: there is no
 * `newId` or `config` here for a receipt to be built from.
 */
export type AuthorizeDeps = {
  readonly readSnapshot: (pool: string, date: string) => Snapshot;
  readonly hasher: Hasher;
  readonly now: () => string;
  /** Reads the committed registry with every deployment policy already merged in. */
  readonly readEvidence: () => GateEvidence;
  readonly deriveProgramAddress?: unknown;
  readonly trust: TrustConfig;
  readonly readGenesis: GenesisReader;
  readonly cluster: Cluster;
};

/** The snapshot that was read, the instant it was decided at, and the decision. */
export type AuthorizedSimulation = {
  readonly snapshot: Snapshot;
  readonly asOf: string;
  /** Granted or refused. A refusal is a value here so a route can report it verbatim. */
  readonly gate: RunGate;
};

/**
 * Decides whether this run may happen, from the deployment's own bytes and clock.
 *
 * A classification refusal, an R45 pool-binding refusal and the R49/R50 trust refusals are
 * all **returned**. A snapshot that cannot be read or that fails its own hash still throws,
 * because that is not a decision about authorization — it is a missing or corrupt file, and
 * the boundary maps it to a different status.
 */
export async function authorizeSimulation(
  deps: AuthorizeDeps,
  request: AuthorizeRequest,
): Promise<AuthorizedSimulation> {
  const snapshot = deps.readSnapshot(request.pool, request.date);
  assertSnapshot(snapshot, request, deps.hasher);

  const asOf = deps.now();

  // R45 before the registry is read: the binding is a fact about the data, so a forged
  // snapshot is refused without evidence being loaded at all.
  const binding = refusalFrom(() => {
    assertPoolBinding(snapshot, request);
  });
  if (binding !== null) return { snapshot, asOf, gate: binding };

  // Read once, so every decision about this run is made from the same bytes. A file
  // rewritten between two reads could have one rule decided from one revision and another
  // from the next.
  const evidence = deps.readEvidence();

  // Trust before classification: a classification computed from an unauthorised registry is
  // an answer to the wrong question.
  const untrusted = await trustRefusal(deps, evidence);
  if (untrusted !== null) return { snapshot, asOf, gate: untrusted };

  return { snapshot, asOf, gate: gateOf({ deps, request, snapshot, asOf, evidence }) };
}

/**
 * `gateRun` over the evidence, with the snapshot's own type rather than the request's model.
 *
 * The two can disagree, and §7.2 exists because they can: reading the type from the same
 * place the engine reads it is what makes the disagreement visible instead of assumed.
 */
function gateOf(input: {
  readonly deps: AuthorizeDeps;
  readonly request: AuthorizeRequest;
  readonly snapshot: Snapshot;
  readonly asOf: string;
  readonly evidence: GateEvidence;
}): RunGate {
  const { deps, request, snapshot, asOf, evidence } = input;

  return gateRun({
    evidence,
    pool: request.pool,
    snapshotType: snapshot.pool.type,
    params: request.params,
    asOf,
    hasher: deps.hasher,
    deriveProgramAddress: deps.deriveProgramAddress,
  });
}

/**
 * R49 then R50, as a refusal value or `null`.
 *
 * The **committed** document is what a signature covers, not the merged one: an operator
 * signs bytes in `data/registry/registry.json`, and cannot sign a document that only exists
 * after a deployment merged its own policy values into it.
 *
 * ## Why an absent registry is left to R01 rather than reported as R49
 *
 * There is no document to verify when `registry` is not a record, so asking whether a key
 * signed it would report a *trust* failure for what is really a *missing evidence* failure.
 * Those send an operator to different places, so the trust check defers and `classify`
 * refuses with R01. Nothing is weakened: R01 is also a refusal.
 */
async function trustRefusal(deps: AuthorizeDeps, evidence: GateEvidence): Promise<RunGate | null> {
  const registry = evidence.committedRegistry ?? evidence.registry;

  if (isRecord(registry)) {
    const trust = verifyRegistryTrust({ registry, trust: deps.trust, hasher: deps.hasher });
    if (!trust.ok) return refused(trust.refusal.rule, trust.refusal.reason);
  }

  const genesis = await verifyRuntimeGenesis({ expected: deps.cluster, readGenesis: deps.readGenesis });
  if (!genesis.ok) return refused(genesis.refusal.rule, genesis.refusal.reason);

  return null;
}

/** Runs a throwing check, returning the refusal it raised as a value. */
function refusalFrom(check: () => void): RunGate | null {
  try {
    check();
    return null;
  } catch (error) {
    if (error instanceof SimulationRefused) return refused(error.rule, error.message);
    throw error;
  }
}

function refused(rule: string, reason: string): RunGate {
  return { ok: false, rule, reason };
}

/**
 * Refuses a snapshot that does not match its own `canonicalHash`.
 *
 * The message names the pool, the date, the stored hash and the computed one, so a failure
 * says which file is wrong instead of only that something is. The computed value comes from
 * the same `snapshotHashPayload` definition the reader and verifier use, so there is one
 * answer to "what does the hash cover".
 */
function assertSnapshot(snapshot: Snapshot, request: AuthorizeRequest, hasher: Hasher): void {
  const computed = digestWith(hasher, snapshotHashPayload(snapshot));
  if (computed === snapshot.canonicalHash) return;

  throw new Error(
    `runSimulation: snapshot ${request.pool}/${request.date} failed its own hash ` +
      `(stored ${snapshot.canonicalHash}, computed ${computed}). ` +
      "Refusing to simulate data that cannot be verified.",
  );
}
