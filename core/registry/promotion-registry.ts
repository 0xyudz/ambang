/**
 * Assembling a registry document from verified observations, and refusing to guess.
 *
 * ## Why the document is built rather than written
 *
 * A registry is seven sections that must agree with each other, and `promotion-sections.ts`
 * explains why generating them beats writing them. This file is the other half of that
 * decision: the checks that must pass **before** a section is generated, so a document is
 * never assembled from parts that disagree.
 *
 * ## Why every section is built from a *resolved* pair
 *
 * The builders iterate `resolvedPools`, which is `(pool, declaration)` pairs produced only
 * after every pool was matched to a declaration. That is what makes "a pool whose family is
 * unknown" impossible to assemble rather than merely unlikely: there is no code path that
 * writes a mechanism record without a declared family in hand, so there is no default to get
 * wrong.
 *
 * ## Why `network` is a parameter and not a constant
 *
 * R04 looks an entry up under `<network>:<pool>` and R05 requires the entry's own `network`
 * to equal the registry's. The value has to match the network the captures were taken on —
 * `mainnet-beta` here — and hard-coding it would be a second statement of a fact the
 * observations already carry. It is passed in so a caller promoting another cluster's
 * captures gets a registry that says so.
 *
 * ## What this module will not do
 *
 * It will not write `maxEvidenceAgeDays`. That value is an operator policy decision with no
 * default in the contract (Phase 3.12 §5.6, R36), and a builder that filled it in would be
 * choosing a policy by accident. The section is emitted empty, so R36 refuses every pool
 * until an operator supplies the number — which is the documented, correct state.
 */
import type { MechanismFamily } from "../types/mechanism.js";
import type { VerifiedPool, VerifiedProgram } from "./promotion-observation.js";
import {
  capabilitiesOf,
  evidenceOf,
  layoutsOf,
  mechanismsOf,
  poolsOf,
  programsOf,
} from "./promotion-sections.js";
import type { ResolvedPool } from "./promotion-sections.js";

/**
 * A declared fact about a program that the account bytes cannot carry.
 *
 * `family` is what the venue *is*: a Raydium CLMM pool's bytes say "owned by CAMMCzo5…,
 * 1544 bytes, discriminator f7ede3f5…", and nothing in them says "clmm". That mapping is
 * external knowledge, so it is an input to the build rather than something derived from a
 * capture. `modelAvailable` is a separate claim: whether the engine has a model for that
 * family.
 */
export type ProgramDeclaration = {
  readonly programId: string;
  readonly family: MechanismFamily;
  /** `false` for a family the engine recognises and cannot calculate. */
  readonly modelAvailable: boolean;
};

/** Everything the build needs, all of it already verified or explicitly declared. */
export type RegistryBuildInput = {
  readonly network: string;
  readonly registryVersion: string;
  /** The verified pool observations, in any order. */
  readonly pools: readonly VerifiedPool[];
  /** The verified program observations, in any order. */
  readonly programs: readonly VerifiedProgram[];
  /** The family and model-availability of each program the pools name. */
  readonly declarations: readonly ProgramDeclaration[];
};

export type RegistryBuild =
  | { readonly ok: true; readonly registry: Record<string, unknown> }
  | { readonly ok: false; readonly problems: readonly string[] };

/** A registry document, or every reason one could not be assembled. */
export function buildRegistry(input: RegistryBuildInput): RegistryBuild {
  const problems = [...duplicateProblems(input), ...declarationProblems(input)];
  if (problems.length > 0) return { ok: false, problems };

  const resolved = resolvePools(input);

  return { ok: true, registry: registryOf(input, resolved) };
}

/** The document itself, once the coherence checks have passed. */
function registryOf(input: RegistryBuildInput, resolved: readonly ResolvedPool[]): Record<string, unknown> {
  return {
    schema: "registry/v1",
    network: input.network,
    registryVersion: input.registryVersion,
    mechanisms: mechanismsOf(resolved),
    capabilities: capabilitiesOf(resolved),
    layouts: layoutsOf(resolved),
    programs: programsOf(input.programs),
    evidence: evidenceOf(input.pools, input.programs),
    pools: poolsOf(input.network, input.programs, resolved),
    maxEvidenceAgeDays: {},
  };
}

/** Two observations for one account, or two declarations for one program, are ambiguous. */
function duplicateProblems(input: RegistryBuildInput): readonly string[] {
  return [
    ...duplicatesOf(input.pools.map((pool) => pool.poolAddress), "pool"),
    ...duplicatesOf(input.programs.map((program) => program.programId), "program"),
    ...duplicatesOf(input.declarations.map((entry) => entry.programId), "declaration"),
  ];
}

function duplicatesOf(values: readonly string[], label: string): readonly string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();

  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }

  return [...repeated].map((value) => `duplicate ${label}: ${value}`);
}

/**
 * Every pool must name a declared program, and every declaration must have a deployment.
 *
 * The second half matters for a different reason than the first: a declared program with no
 * deployment observation would produce a `programs` record with no `programDataHash` behind
 * it, so R35 would have nothing to compare and the record would be a claim with no evidence.
 */
function declarationProblems(input: RegistryBuildInput): readonly string[] {
  const declared = new Set(input.declarations.map((entry) => entry.programId));
  const deployed = new Set(input.programs.map((program) => program.programId));
  const problems: string[] = [];

  for (const pool of input.pools) {
    if (!declared.has(pool.programId)) {
      problems.push(`pool ${pool.poolAddress} names undeclared program ${pool.programId}`);
    }
  }
  for (const entry of input.declarations) {
    if (!deployed.has(entry.programId)) {
      problems.push(`program ${entry.programId} is declared but has no verified deployment`);
    }
  }

  return problems;
}

/**
 * The `(pool, declaration)` pairs every section is built from.
 *
 * A pool with no declaration is dropped here rather than given a default. That is safe only
 * because `declarationProblems` has already refused the whole build in that case, so this list
 * is never the thing that decides whether an unauthorised pool appears — but it must still
 * not fabricate a family, because a future caller could reorder the checks.
 */
function resolvePools(input: RegistryBuildInput): readonly ResolvedPool[] {
  const byProgram = new Map(input.declarations.map((entry) => [entry.programId, entry]));
  const resolved: ResolvedPool[] = [];

  for (const pool of input.pools) {
    const declared = byProgram.get(pool.programId);
    if (declared !== undefined) resolved.push({ pool, declared });
  }

  return resolved;
}
