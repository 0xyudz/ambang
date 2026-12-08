/**
 * The attack matrix the Stage C battery drives every production surface with.
 *
 * ## What an "attack" is
 *
 * One way the committed evidence can be wrong, expressed as a mutation of the one
 * coherent fixture in `tests/unit/registry/fixture.ts`, plus the rule id Phase 3.12's
 * table says that mutation must produce. Each attack is a claim about a *rule*, and the
 * assertion that lives in the two battery files is that the claim is true.
 *
 * ## Why the expected rules are literals here
 *
 * Everywhere else in this repository a rule id is read from the classifier rather than
 * written down, because a test that hardcodes the answer stops testing anything once the
 * answer changes. That reasoning does not apply to this file: the whole point of an
 * adversarial battery is that the *contract* says which rule a given defect produces, and
 * a battery that accepted whatever rule came back would be asserting only "something
 * refused". So the ids are literals, and they are the specification.
 *
 * Each one was measured against the built classifier before it was written down; the
 * measurement is reproducible by running `gateFor` over the attack.
 *
 * ## Why the mutations are shared rather than duplicated
 *
 * The gate-level file asserts that each attack refuses, and the surface-level file
 * asserts that each surface refuses *for that attack*. Two copies of the matrix would
 * drift, and the drift would be invisible: both files would still pass, and the surfaces
 * would be tested against a different set of defects than the classifier.
 */
import { sha256 } from "../../adapters/storage/sha256.js";
import { gateRun } from "../../application/gate-run.js";
import {
  AS_OF,
  POOL,
  artifactsOf,
  buildFixture,
  capabilityOf,
  entryOf,
  evidenceOf,
  hashOf,
  registryOf,
} from "../unit/registry/fixture.js";
import type { GateEvidence } from "../../application/gate-run.js";
import type { Fixture } from "../unit/registry/fixture.js";
import type { RunGate } from "../../core/types/authorization.js";
import type { SimParams } from "../../core/types/sim-params.js";

/** The parameters the fixture's CLMM mechanism authorizes. */
export const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 30,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

/** The knobs a case may turn instead of mutating the fixture. */
type Over = {
  readonly asOf?: string;
  /** `unknown` so a case can pass a snapshot type the `PoolType` union forbids. */
  readonly snapshotType?: unknown;
  /** `unknown` so a case can pass a params object with no `model` field at all. */
  readonly params?: unknown;
  readonly pool?: string;
};

export type Attack = {
  /** What is wrong, in the words a refusal report would use. */
  readonly name: string;
  /** The rule Phase 3.12 says this defect produces. */
  readonly expected: string;
  readonly mutate?: (fixture: Fixture) => void;
  readonly over?: Over;
  /** When set, the evidence is this instead of the fixture's. */
  readonly evidence?: GateEvidence;
};

const OTHER_POOL = "So11111111111111111111111111111111111111112";

/**
 * Every attack, in the order the rule table lists them.
 *
 * `R02` (invalid `asOf`) and `R03` (clock behind evidence) are absent: both are defects
 * in the *clock* rather than in the evidence, and the surfaces under test take the clock
 * from `deps.now()` or `context.now()` rather than from the request. They are covered
 * where the clock is an input — `tests/unit/registry/rules.test.ts` — and adding them
 * here would assert a scenario no surface can be handed.
 */
export const ATTACKS: readonly Attack[] = [
  {
    name: "no registry committed at all",
    expected: "R01",
    evidence: { registry: null, artifacts: {} },
  },
  {
    name: "the registry is a scalar, not a document",
    expected: "R01",
    evidence: { registry: 42, artifacts: {} },
  },
  {
    name: "the registry omits the pools section",
    expected: "R01",
    mutate: (fixture) => {
      delete fixture.registry.pools;
    },
  },
  {
    name: "the pool has no registry entry",
    expected: "R04",
    mutate: (fixture) => {
      delete registryOf(fixture).pools[`solana:${POOL}`];
    },
  },
  {
    name: "the entry names a different pool address",
    expected: "R06",
    mutate: (fixture) => {
      entryOf(fixture).poolAddress = OTHER_POOL;
    },
  },
  {
    name: "the entry names a different network",
    expected: "R05",
    mutate: (fixture) => {
      entryOf(fixture).network = "ethereum";
    },
  },
  {
    name: "the pool artifact is missing from the store",
    expected: "R13",
    mutate: (fixture) => {
      delete artifactsOf(fixture)["ev-pool.json"];
    },
  },
  {
    name: "the pool artifact does not hash to its recorded digest",
    expected: "R15",
    mutate: (fixture) => {
      evidenceOf(fixture).artifactDigest = `sha256:${"0".repeat(64)}`;
    },
  },
  {
    name: "the recorded digest is not a digest",
    expected: "R14",
    mutate: (fixture) => {
      evidenceOf(fixture).artifactDigest = "not-a-digest";
    },
  },
  {
    name: "the artifact answers about a different pool",
    expected: "R16",
    mutate: (fixture) => {
      // Re-record the digest, so the case reaches the pool binding rather than stopping
      // at the byte check. Without this the attack would be a duplicate of the one above.
      const artifact = artifactsOf(fixture)["ev-pool.json"] as { request: { address: string } };
      artifact.request.address = OTHER_POOL;
      evidenceOf(fixture).artifactDigest = hashOf(artifact);
    },
  },
  {
    name: "the evidence is superseded by a live head",
    expected: "R10",
    mutate: (fixture) => {
      evidenceOf(fixture).supersededBy = "ev-pool-2";
      registryOf(fixture).evidence["ev-pool-2"] = {
        ...evidenceOf(fixture),
        evidenceId: "ev-pool-2",
        supersededBy: null,
      };
    },
  },
  {
    name: "the supersession chain is a cycle",
    expected: "R11",
    mutate: (fixture) => {
      evidenceOf(fixture).supersededBy = "ev-pool";
    },
  },
  {
    name: "the evidence is older than its configured age limit",
    expected: "R38",
    over: { asOf: "2027-06-01T00:00:00Z" },
  },
  {
    name: "the evidence expired before the run",
    expected: "R39",
    mutate: (fixture) => {
      entryOf(fixture).expiresAt = "2026-12-02T00:00:00Z";
    },
  },
  {
    name: "the age limit is unset, so nothing can be called fresh",
    expected: "R36",
    mutate: (fixture) => {
      delete (fixture.registry.maxEvidenceAgeDays as Record<string, unknown>)["pool-selector"];
    },
  },
  {
    name: "the mechanism record is absent",
    expected: "R24",
    mutate: (fixture) => {
      delete registryOf(fixture).mechanisms["raydium:poolstate-clmm"];
    },
  },
  {
    name: "the capability says the engine has no model",
    expected: "R41",
    mutate: (fixture) => {
      capabilityOf(fixture).modelAvailable = false;
    },
  },
  {
    name: "the layout record is absent",
    expected: "R20",
    mutate: (fixture) => {
      delete registryOf(fixture).layouts[
        "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK:1544:f7ede3f5d7c3de46"
      ];
    },
  },
  {
    name: "the program deployment record is absent",
    expected: "R33",
    mutate: (fixture) => {
      delete registryOf(fixture).programs["CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK"];
    },
  },
  {
    name: "the snapshot type is unknown, which PoolType cannot model",
    expected: "R31",
    over: { snapshotType: "unknown" },
  },
  {
    name: "the snapshot type disagrees with the classified family",
    expected: "R32",
    over: { snapshotType: "cp" },
  },
  {
    name: "the request asks for a model the classification did not authorize",
    expected: "R32",
    over: { params: { ...PARAMS, model: "cp" } },
  },
  {
    name: "the request asks for a model that is not an engine model",
    expected: "R32",
    over: { params: { ...PARAMS, model: "dlmm" } },
  },
  {
    name: "the request carries no model at all",
    expected: "R32",
    over: { params: { size: 1000, widthPct: 10 } },
  },
  {
    name: "the run names a pool the registry does not hold",
    expected: "R04",
    over: { pool: OTHER_POOL },
  },
];

/** The fixture for an attack, already mutated. */
export function fixtureFor(attack: Attack): Fixture {
  const fixture = buildFixture();
  attack.mutate?.(fixture);

  return fixture;
}

/** The evidence the surfaces are handed for an attack. */
export function evidenceFor(attack: Attack): GateEvidence {
  if (attack.evidence !== undefined) return attack.evidence;

  const fixture = fixtureFor(attack);

  return { registry: fixture.registry, artifacts: fixture.artifacts };
}

/** The gate an attack produces, through the real `gateRun`. */
export function gateFor(attack: Attack): RunGate {
  return gateRun({
    evidence: evidenceFor(attack),
    pool: attack.over?.pool ?? POOL,
    snapshotType: attack.over?.snapshotType ?? "clmm",
    params: attack.over?.params ?? PARAMS,
    asOf: attack.over?.asOf ?? AS_OF,
    hasher: sha256,
  });
}

/**
 * The `SimParams` an attack requests.
 *
 * The cast is the matrix admitting that one case passes a params object the type forbids
 * — a request with no `model`. `gateRun` takes `params` as `unknown` precisely so that
 * case is expressible, and the refusal happens before anything reads the field.
 */
export function paramsFor(attack: Attack): SimParams {
  return (attack.over?.params as SimParams | undefined) ?? PARAMS;
}
