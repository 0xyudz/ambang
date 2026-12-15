/**
 * The seven sections of a registry, each generated from one list of resolved pools.
 *
 * ## Why the sections are generated rather than written
 *
 * A registry is seven sections that must agree with each other: a pool entry names a
 * mechanism, a layout and an evidence record; the mechanism names the layout; the layout
 * names a program and a shape; the program names a deployment; and every evidence id must
 * resolve. Hand-writing that graph means writing the same fact in four places, and the day
 * one copy drifts the classifier refuses a pool for a reason nobody can find.
 *
 * So every section is generated from `resolvedPools` — `(pool, declaration)` pairs produced
 * only after every pool was matched to a declaration. A pool and its program cannot be filed
 * under different mechanisms because there is no second place to file them.
 *
 * ## Why `mechanismId` is derived from the program, not from the DEX name
 *
 * `raydium-clmm` is a *venue label in a snapshot*, not a mechanism. R24/R25 ask what
 * mechanism the account bytes belong to, and the only identity the bytes carry is their owner
 * program plus their discriminator. So the id is derived from that pair, and the family comes
 * from the declaration — a value this module refuses to invent, because "which family is this
 * program" is a venue question and not a byte question.
 *
 * ## Why `programDataHash` comes from the observation
 *
 * It was compared to `config/registry-expectations.json` before the observation existed.
 * Reading it out of the artifact here would be the self-agreement defect R35's header
 * describes: the artifact would be vouching for itself.
 */
import type { VerifiedPool, VerifiedProgram } from "./promotion-observation.js";
import type { ProgramDeclaration } from "./promotion-registry.js";

/** A pool matched to the declaration that says what its program is. */
export type ResolvedPool = { readonly pool: VerifiedPool; readonly declared: ProgramDeclaration };

/** `<programId>:<space>:<discriminator>` — the shape the bytes and the expectation agree on. */
export function layoutKeyOf(pool: VerifiedPool): string {
  return `${pool.programId}:${pool.space}:${pool.discriminator}`;
}

/**
 * `<programId>:<discriminator>` — a mechanism id that names the program and the shape.
 *
 * Deliberately not the venue name. Two venues can deploy the same program, and one venue can
 * deploy two account shapes on two programs; the program plus the discriminator is the pair
 * that identifies the account type, which is the question R24 asks.
 */
export function mechanismIdOf(pool: VerifiedPool): string {
  return `${pool.programId}:${pool.discriminator}`;
}

export function mechanismsOf(resolved: readonly ResolvedPool[]): Record<string, unknown> {
  const section: Record<string, unknown> = {};

  for (const { pool, declared } of resolved) {
    const mechanismId = mechanismIdOf(pool);
    section[mechanismId] = { mechanismId, family: declared.family, layoutKey: layoutKeyOf(pool) };
  }

  return section;
}

export function capabilitiesOf(resolved: readonly ResolvedPool[]): Record<string, unknown> {
  const section: Record<string, unknown> = {};

  for (const { pool, declared } of resolved) {
    const mechanismId = mechanismIdOf(pool);
    section[mechanismId] = {
      mechanismId,
      engineModel: declared.family,
      modelAvailable: declared.modelAvailable,
    };
  }

  return section;
}

export function layoutsOf(resolved: readonly ResolvedPool[]): Record<string, unknown> {
  const section: Record<string, unknown> = {};

  for (const { pool } of resolved) {
    const layoutKey = layoutKeyOf(pool);
    section[layoutKey] = {
      layoutKey,
      programId: pool.programId,
      space: pool.space,
      discriminator: pool.discriminator,
    };
  }

  return section;
}

/** One record per program, from the deployment observation that was verified against it. */
export function programsOf(programs: readonly VerifiedProgram[]): Record<string, unknown> {
  const section: Record<string, unknown> = {};

  for (const program of programs) {
    section[program.programId] = {
      programId: program.programId,
      loaderProgramId: program.loaderProgramId,
      programDataHash: program.programDataHash,
    };
  }

  return section;
}

/** Every pool and program observation, keyed by its own evidence id. */
export function evidenceOf(
  pools: readonly VerifiedPool[],
  programs: readonly VerifiedProgram[],
): Record<string, unknown> {
  const section: Record<string, unknown> = {};

  for (const observation of [...pools, ...programs]) {
    section[observation.evidenceId] = {
      evidenceId: observation.evidenceId,
      kind: observation.kind,
      observedAt: observation.observedAt,
      artifactPath: observation.artifactPath,
      artifactDigest: observation.artifactDigest,
      verificationStatus: "verified-in-repo",
      supersededBy: null,
    };
  }

  return section;
}

/**
 * One entry per pool, keyed `<network>:<pool>`.
 *
 * `programEvidenceId` is the deployment observation of the pool's own program, found by
 * program id rather than by position. A pool whose program has no deployment observation gets
 * `null`, which R34 refuses — the honest answer, because R33/R35 have nothing to compare and
 * a fabricated link would be worse than the refusal.
 */
export function poolsOf(
  network: string,
  programs: readonly VerifiedProgram[],
  resolved: readonly ResolvedPool[],
): Record<string, unknown> {
  const section: Record<string, unknown> = {};

  for (const { pool } of resolved) {
    section[`${network}:${pool.poolAddress}`] = {
      network,
      poolAddress: pool.poolAddress,
      evidenceId: pool.evidenceId,
      programEvidenceId: programEvidenceIdOf(programs, pool.programId),
      mechanismId: mechanismIdOf(pool),
      layoutKey: layoutKeyOf(pool),
      observedProgramId: pool.programId,
      expiresAt: null,
      lastRefresh: null,
    };
  }

  return section;
}

/** The evidence id of a program's deployment, or `null` when none was verified. */
function programEvidenceIdOf(programs: readonly VerifiedProgram[], programId: string): string | null {
  const found = programs.find((program) => program.programId === programId);

  return found === undefined ? null : found.evidenceId;
}
