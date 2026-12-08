/**
 * A real `RunGate`, computed the way production computes one.
 *
 * ## Why the tests do not build a gate literal
 *
 * `RunGate` is a plain object, so a test *could* write
 * `{ ok: true, authorization: {...} }` and every consumer would accept it. That is
 * exactly the forgeable boundary Stage C removed, and a helper that did it would put
 * the hole back — in the test suite, where it is hardest to notice, and then spread
 * to every case that needed "a gate".
 *
 * So this calls `gateRun`, the same function `runSimulation` and every page call, over
 * the synthetic registry in `fixture.ts`. The authorization it returns therefore came
 * from `classify`, carries a registry digest computed from the registry it read, and
 * would be refused by `authorizeRun` if any of its five fields disagreed with the
 * request. A case that wants a *refused* gate mutates the fixture, and the refusal is
 * the classifier's own rule rather than a sentence the test invented.
 *
 * ## Why the fixture pool address
 *
 * `gateFor`-style helpers take the pool from the snapshot. These tests have no
 * snapshot — the fixture registry describes an account that was never recorded — so the
 * pool is `POOL` from `fixture.ts` and the snapshot type is whatever the caller says.
 * That is the same two values `classify` takes, which is the point: the helper is a
 * thin wrapper over the real input, not a second implementation of it.
 */
import { gateRun } from "../../../application/gate-run.js";
import { sha256 } from "../../../adapters/storage/sha256.js";
import { AS_OF, buildFixture, inputOf, POOL } from "./fixture.js";
import type { Fixture } from "./fixture.js";
import type { RunGate } from "../../../core/types/authorization.js";
import type { SimParams } from "../../../core/types/sim-params.js";

/** The model a `SimParams` must carry for the fixture's CLMM mechanism. */
export const GATED_PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 30,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

export type GateOptions = {
  /** The fixture to classify. Defaults to a fresh `buildFixture()`. */
  readonly fixture?: Fixture;
  /** The `SimParams` the run asks for; `.model` is compared against the family. */
  readonly params?: SimParams;
  /** The snapshot's own type. `unknown` so a case can pass a value the type forbids. */
  readonly snapshotType?: unknown;
  /** The pool address the run names. */
  readonly pool?: string;
  /** The trusted instant the classification is decided at. */
  readonly asOf?: string;
};

/**
 * A gate for the fixture, or the classifier's refusal.
 *
 * Returns whatever `gateRun` returns, including a refusal: a case asserting a refused
 * path needs the refusal value, and a helper that threw would make the assertion about
 * the helper rather than about the boundary.
 */
export function gateOf(options: GateOptions = {}): RunGate {
  const fixture = options.fixture ?? buildFixture();
  const input = inputOf(fixture, {
    ...(options.snapshotType === undefined ? {} : { snapshotType: options.snapshotType }),
    ...(options.pool === undefined ? {} : { pool: options.pool }),
    ...(options.asOf === undefined ? {} : { asOf: options.asOf }),
  });

  return gateRun({
    evidence: { registry: input.registry, artifacts: input.artifacts },
    pool: input.pool,
    snapshotType: input.snapshotType,
    params: options.params ?? GATED_PARAMS,
    asOf: input.asOf,
    hasher: sha256,
  });
}

/**
 * The authorized gate, or a throw naming what the fixture did wrong.
 *
 * For the cases that need a *granting* gate and are not themselves about the refusal.
 * A throw here is a fixture bug — the baseline registry is asserted
 * `verified-supported` in `tests/unit/registry/classify.test.ts` — so failing loudly is
 * right; the alternative is a silently refused gate that makes the assertion under test
 * pass for the wrong reason.
 */
export function authorizedGate(options: GateOptions = {}): RunGate {
  const gate = gateOf(options);
  if (!gate.ok) throw new Error(`the fixture gate refused: ${gate.rule} ${gate.reason}`);

  return gate;
}

/**
 * A gate that genuinely refused, for the tests that assert a refused path.
 *
 * ## Why this is not `{ ok: false, ... }`
 *
 * A hand-written refusal would let a test assert a rule id the classifier never
 * produced, and every refusal test would keep passing after the rule it names had been
 * renamed or deleted. So this runs the real `gateRun` over **the evidence production
 * reads**: no registry at all, which is the state of this repository (P-1). R01 fires
 * because the registry is `null`, which is exactly the refusal a shipped page shows.
 *
 * ## Why `R01` and not some more interesting rule
 *
 * Because it is the one that is actually true here. A fixture that manufactured a
 * stale-evidence refusal would be asserting a scenario the repository cannot reach, and
 * a reader could mistake it for evidence that the freshness rules are wired up in
 * production. The rule-specific refusal cases live in `tests/unit/registry/`, where the
 * fixture is mutated and the refusal is the subject.
 */
export function refusedGate(): RunGate {
  return gateRun({
    evidence: { registry: null, artifacts: {} },
    pool: POOL,
    snapshotType: "clmm",
    params: GATED_PARAMS,
    asOf: AS_OF,
    hasher: sha256,
  });
}

/** The pool address the fixture registers, re-exported so callers need one import. */
export const FIXTURE_POOL = POOL;
