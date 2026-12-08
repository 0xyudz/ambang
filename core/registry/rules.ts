/**
 * The 41 rules, as data, with one stable id and one reason each.
 *
 * ## Why the table is separate from the code that enforces it
 *
 * Phase 3.11 M6 measured three shared refusal ids and one id that collided with
 * a state name, so a reader could not tell which check fired. The repair gives
 * every rule a distinct id and a distinct reason. Keeping the table in one place
 * makes that a property a test can assert — 41 keys, 41 values, 41 unique ids —
 * rather than something a reviewer has to diff across twelve modules.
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
} as const;

export type RuleId = keyof typeof RULES;

/** Every id, in contract order. A test asserts 41 unique and none a state name. */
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
