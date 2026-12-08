/**
 * Two unions that look alike, and must never be merged.
 *
 * `MECHANISM_FAMILIES` is what a registry may **identify**: the mechanisms a pool
 * can be. `ENGINE_MODELS` (in `./authorization.js`) is what the engine can
 * **calculate**. `dlmm` is a real mechanism and a real family; it has no engine
 * model, so a DLMM pool is recognised and never authorised.
 *
 * Phase 3.13 Stage A carried this distinction forward as design clarification O3.
 * Phase 3.12 §6.3 (R25) validates a mechanism record against the wide union;
 * §7.2 line 933 (R41) validates an authorization against the narrow one. Using
 * the narrow union for R25 would report a valid DLMM record as
 * `mechanism-record-malformed` — the exact misclassification the distinction
 * exists to prevent.
 *
 * `"unknown"` is deliberately absent from both. `PoolType` has an `unknown`
 * member, and that member means "nobody recorded what this pool is". A pool
 * whose type is unknown is `unresolved` (R31); it is never a family, and it is
 * never an engine model.
 */

/** Mechanisms a registry record may declare. */
export const MECHANISM_FAMILIES = ["clmm", "cp", "dlmm"] as const;

export type MechanismFamily = (typeof MECHANISM_FAMILIES)[number];

/**
 * The two evidence kinds this contract consumes.
 *
 * `pool-metadata` and `account-layout` are deleted from the contract, not
 * deprecated: neither had a consumer in R01–R41, and `account-layout` carried a
 * `null` age limit that made a 2020 artifact permanently fresh (Phase 3.12
 * §4.2). With the kind gone, that attack is unrepresentable rather than refused.
 */
export const EVIDENCE_KINDS = ["pool-selector", "program-deployment"] as const;

export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
