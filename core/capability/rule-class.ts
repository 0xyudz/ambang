/**
 * Which refusal is a security control, which is unsupported, and which is a data gap.
 *
 * ## Why this table has to exist
 *
 * The classifier returns one refusal per pool, and until now every refusal rendered as the
 * same chip. But the statuses are *remedies*, and a refusal's remedy is decided by the rule
 * that fired, not by the fact that a rule fired:
 *
 *   - **R36** — the deployment configured no freshness policy. An operator must supply one.
 *   - **R46** — the evidence was read at a commitment weaker than the deployment's minimum.
 *   - **R47** — the evidence declares an endpoint the deployment has not approved.
 *   - **R49** — the registry's signature could not be verified against a trusted key.
 *   - **R50** — the RPC is not the cluster the deployment expects.
 *   - **R51** — the artifact records no provenance, so its origin cannot be shown.
 *
 * Every one of those is a control that must hold before a capability may be used, and **no
 * amount of additional data closes any of them**. Telling a reader "insufficient data" there
 * sends them to go and collect more evidence, which cannot help.
 *
 * The remaining rules are the opposite: a missing file, an unreadable artifact, a stale
 * observation, an unidentified mechanism. Those are closed by recording or re-recording
 * evidence, and calling them a security failure would tell an operator to inspect a control
 * that is working correctly.
 *
 * R41 is neither: the evidence is present and current, and the engine has no model for the
 * mechanism. That is Ambang's work to do, so it gets its own status.
 *
 * ## Why the default is `insufficient-data`
 *
 * A new rule added to `RULES` without being listed here is treated as a data gap. That is the
 * safe direction: `insufficient-data` grants nothing and claims nothing about the deployment's
 * security posture. The reverse default — assuming a new rule is a security control — would
 * tell operators to investigate a control that may not exist. The test asserts every id in the
 * security set is a real rule id, so a typo fails loudly.
 */
import type { CapabilityStatus } from "../types/capability.js";

/**
 * The rules that enforce a control rather than measure the data.
 *
 * Each is bound to `registryHash` (R36, R46, R47 are read from the hashed registry) or is
 * decided at the application boundary before any classification is trusted (R49, R50), or is
 * a digest-covered provenance field (R51). None can be satisfied by collecting more candles.
 */
const SECURITY_RULES: ReadonlySet<string> = new Set([
  "R36",
  "R46",
  "R47",
  "R49",
  "R50",
  "R51",
]);

/**
 * R41: the mechanism was identified and the engine has no model for it.
 *
 * Not a control and not a data gap. The evidence is present, readable and current; what is
 * missing is a model, which is Ambang's work and not the operator's or the recorder's.
 */
const UNSUPPORTED_RULE = "R41";

/**
 * The status a refusal implies.
 *
 * A refusal whose rule is in neither set is a data gap: the evidence that would close it is
 * absent, unreadable, stale, or not yet recorded.
 */
export function statusOfRefusal(rule: string): CapabilityStatus {
  if (SECURITY_RULES.has(rule)) return "security-requirement-not-satisfied";
  if (rule === UNSUPPORTED_RULE) return "unsupported-by-this-build";

  return "insufficient-data";
}

/** Every rule id this table treats as a control. Exported so a test can check them. */
export function securityRuleIds(): readonly string[] {
  return [...SECURITY_RULES];
}
