/**
 * The 48 rules, as data, with one stable id and one reason each.
 *
 * ## Why the table is separate from the code that enforces it
 *
 * Phase 3.11 M6 measured three shared refusal ids and one id that collided with
 * a state name, so a reader could not tell which check fired. The repair gives
 * every rule a distinct id and a distinct reason. Keeping the table in one place
 * makes that a property a test can assert — one key, one value and one unique id per
 * rule — rather than something a reviewer has to diff across twelve modules.
 *
 * The id is the discriminator a test asserts on, because it stays stable when a
 * reason is reworded. The reason is the sentence a reader sees; a `detail`
 * suffix narrows it (`entry-unknown-key:observedAt`) without changing which rule
 * fired.
 */
import type { RuleRefusal } from "../types/classification.js";

export const RULES = {
  R01: "registry-malformed",
  R02: "invalid-asof",
  R03: "clock-behind-evidence",
  R04: "registry-entry-absent",
  R05: "network-mismatch",
  R06: "pool-address-mismatch",
  R07: "entry-unknown-key",
  R08: "evidence-not-recorded",
  R09: "evidence-not-committed",
  R10: "superseded-evidence",
  R11: "supersession-cycle",
  R12: "evidence-kind-unrecognised",
  R13: "artifact-unreadable",
  R14: "artifact-digest-malformed",
  R15: "artifact-digest-mismatch",
  R16: "evidence-pool-mismatch",
  R17: "artifact-response-malformed",
  R18: "timestamp-disagreement",
  R19: "program-mismatch",
  R20: "layout-absent",
  R21: "layout-program-mismatch",
  R22: "space-mismatch",
  R23: "discriminator-mismatch",
  R24: "mechanism-record-absent",
  R25: "mechanism-record-malformed",
  R26: "mechanism-layout-mismatch",
  R27: "capability-record-absent",
  R28: "capability-record-malformed",
  R29: "capability-contradicts-family",
  R30: "model-availability-not-boolean",
  R31: "pool-type-unrecorded",
  R32: "snapshot-type-conflict",
  R33: "program-record-absent",
  R34: "program-deployment-unrecorded",
  R35: "program-deployment-mismatch",
  R36: "evidence-age-limit-unset",
  R37: "invalid-timestamp",
  R38: "stale-evidence",
  R39: "expired-evidence",
  R40: "evidence-refresh-failed",
  R41: "model-not-implemented",
  R42: "program-evidence-address-mismatch",
  R43: "program-data-account-mismatch",
  R44: "program-binding-unverifiable",
  R45: "snapshot-pool-mismatch",
  R46: "commitment-below-minimum",
  R47: "provider-not-approved",
  // R48 is **retired**: no code path raises it any more, and the id is kept so that R49-R51
  // keep their numbers and a stored receipt that names a rule still resolves to the same
  // meaning. It used to refuse a run whose hourly series had a hole wider than a deployment
  // threshold (`maxHourlyGapSeconds`). That gate was removed because it was a universal
  // restriction built on a false provider assumption: `simulate` reads only `series.day` and
  // is index-based, so an hourly hole cannot change a number the run produces. The two
  // calculations that do read the hourly series assess their own input and report a
  // limitation rather than refusing. Reusing the number for something else would silently
  // reinterpret every historical refusal that named it.
  R48: "hourly-gap-exceeded",
  // R49 and R50 are produced by the application boundary rather than by `classify`, for the
  // same reason R45 is: they are facts about the deployment and its connection, not about the
  // pool. R49 asks whether a trusted key authorised the registry the run is about to be decided
  // from; R50 asks whether the RPC the run talks to is the cluster it claims. Both must refuse
  // before a classification is trusted, and both are named here so a consumer switching on
  // `refusal.rule` can see them.
  R49: "registry-trust-unverified",
  R50: "genesis-cluster-unverified",
  // R51 is produced by `classify` rather than by the application boundary, because it is a
  // fact about the artifact the registry names: does this record carry the provenance and
  // slot the v2 evidence contract requires. It runs after R13-R15 so it reads only bytes the
  // registry already agreed to, and before R46/R47 so a missing identity is reported as a
  // missing field rather than as a provider that failed to match.
  R51: "evidence-provenance-unrecorded",
} as const;

export type RuleId = keyof typeof RULES;

/** Every id, in contract order. A test asserts they are unique and none is a state name. */
export const RULE_IDS = Object.keys(RULES) as readonly RuleId[];

/**
 * Builds a refusal. `detail` narrows the reason without changing the rule.
 *
 * Two refusals sharing a rule id is correct and intended — R13 fires for a
 * missing file and for an unparseable one, and a reader needs to know which. Two
 * refusals sharing a *reason* would be the M6 defect; that is why the base
 * reasons above are distinct.
 */
export function refusalOf(rule: RuleId, detail?: string): RuleRefusal {
  const reason = RULES[rule];
  return { rule, reason: detail === undefined ? reason : `${reason}:${detail}` };
}
