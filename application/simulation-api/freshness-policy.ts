/**
 * Applying deployment policies to the registry the gate reads.
 *
 * ## Why these are merged into the registry, not passed beside it
 *
 * `classify` computes `registryHash` over the **whole** registry document (R01). If a
 * policy were applied after hashing, two runs could share a `registryHash` while being
 * authorized under different policies, and a receipt could not say which one it was
 * issued under. Merging before the gate puts every policy inside the hash, so a receipt
 * binds the policies it was produced under.
 *
 * ## Why the committed registry wins
 *
 * The registry is the committed, auditable authority. These merges exist only to let an
 * operator supply values the repository does not commit. If the registry already declares
 * a policy, that value is kept and the deployment setting is ignored: an explicit committed
 * value is the stronger claim, and overriding it from the environment would make the
 * committed file a lie.
 *
 * ## Why absence is a no-op rather than a default
 *
 * A `null`/absent deployment value means "no policy supplied". Filling in a default here
 * would be inventing a policy, so the merge leaves the registry untouched and the rule that
 * owns that policy either passes (no policy) or refuses (a policy was expected). Which of
 * those is correct is each rule's decision, not this module's.
 */
import { FRESHNESS_POLICY_SCHEMA } from "../../core/registry/freshness-policy.js";
import { isRecord } from "../../core/registry/guards.js";
import type { FreshnessPolicy } from "../../core/registry/freshness-policy.js";
import type { GateEvidence } from "../gate-run.js";

/** The deployment-supplied policies this module can merge. */
export type DeploymentPolicies = {
  /**
   * R36: the evidence freshness policy, already validated by `freshnessPolicyOf`.
   *
   * ## Why a document and not a number
   *
   * Phase 10.9.8 changed R36 from "one day count keyed by evidence kind" to a policy naming
   * **both** evidence kinds plus a clock-skew allowance. This field changed with it, and the
   * reason is a defect the old shape caused: this module used to write
   * `maxEvidenceAgeDays["pool-selector"]`, a field R36 no longer reads. The merge succeeded,
   * the operator's number went into the registry, and R36 refused every pool with
   * `evidence-age-limit-unset` — the setting appeared to take and did nothing.
   *
   * Taking the validated document means this module cannot write a field the rule does not
   * read: it writes `freshnessPolicy`, which is the only key `freshnessPolicyOf` consults.
   */
  readonly freshnessPolicy: FreshnessPolicy | null;
  /** C-9: minimum acceptable RPC commitment level. */
  readonly minCommitmentLevel: string | null;
  /** P2-e: approved provider hosts. */
  readonly approvedProviders: readonly string[] | null;
};

/**
 * Returns the evidence with every supplied policy merged into the registry.
 *
 * Each policy is merged only when the registry does not already declare it, and only when
 * the deployment supplied a value. The registry is hashed by `classify` **after** this, so
 * every merged value is inside `registryHash`.
 */
export function applyDeploymentPolicies(
  evidence: GateEvidence,
  policies: DeploymentPolicies,
): GateEvidence {
  const registry = evidence.registry;
  if (!isRecord(registry)) return evidence;

  const merged: Record<string, unknown> = { ...registry };
  const before = snapshotOf(merged);

  mergeFreshnessPolicy(merged, policies.freshnessPolicy);
  mergeScalar(merged, "minCommitmentLevel", policies.minCommitmentLevel);
  mergeScalar(merged, "approvedProviders", policies.approvedProviders);

  // Identity is preserved when nothing changed, so a caller can rely on "no policy
  // supplied" meaning literally the same evidence object — the contract the R36 tests
  // assert and the reason this function is cheap on the common path.
  if (sameAs(before, merged)) return evidence;

  // The committed document travels with the merged one so R49 can verify a signature over
  // the bytes the operator actually signed. A manifest cannot cover a document that only
  // exists after this deployment merged its own policy values into it.
  return {
    ...evidence,
    registry: merged,
    committedRegistry: evidence.committedRegistry ?? registry,
  };
}

/** The shape of the merged registry that decides whether anything was added. */
function snapshotOf(registry: Record<string, unknown>): string {
  return JSON.stringify([
    registry.freshnessPolicy,
    registry.minCommitmentLevel,
    registry.approvedProviders,
  ]);
}

/** Whether the three policy slots are byte-identical before and after the merges. */
function sameAs(before: string, registry: Record<string, unknown>): boolean {
  return before === snapshotOf(registry);
}

/**
 * R36-only convenience wrapper, kept for the existing call sites and tests.
 *
 * Equivalent to `applyDeploymentPolicies` with only the freshness policy supplied. It is
 * the shape `deps.ts` used before C-9/P2-e existed, and it stays so the R36 contract
 * has one obvious entry point.
 */
export function applyFreshnessPolicy(evidence: GateEvidence, policy: FreshnessPolicy | null): GateEvidence {
  return applyDeploymentPolicies(evidence, {
    freshnessPolicy: policy,
    minCommitmentLevel: null,
    approvedProviders: null,
  });
}

/**
 * Writes the validated freshness policy when the registry declares none.
 *
 * A committed `freshnessPolicy` is never overridden: the registry is the auditable authority
 * and the environment only fills a gap. The whole document is written, not a field inside it,
 * because `freshnessPolicyOf` refuses a partial document — an operator's environment supplies
 * all three values or the startup check refuses it by name.
 */
function mergeFreshnessPolicy(registry: Record<string, unknown>, policy: FreshnessPolicy | null): void {
  if (policy === null) return;
  if (Object.prototype.hasOwnProperty.call(registry, "freshnessPolicy")) return;

  registry.freshnessPolicy = {
    schema: FRESHNESS_POLICY_SCHEMA,
    maxAgeDays: { ...policy.maxAgeDays },
    maxClockSkewSeconds: policy.maxClockSkewSeconds,
  };
}

/**
 * Sets `key` from `value` when supplied and not already committed.
 *
 * `null` means "not supplied" and is a no-op. A committed key is never overridden, for the
 * same reason a committed freshness limit is never overridden.
 */
function mergeScalar(registry: Record<string, unknown>, key: string, value: unknown): void {
  if (value === null) return;
  if (Object.prototype.hasOwnProperty.call(registry, key)) return;

  registry[key] = value;
}
