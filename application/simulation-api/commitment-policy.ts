/**
 * C-9 — resolving the minimum RPC commitment level from the deployment environment.
 *
 * ## Why the level is a policy and not a constant
 *
 * A pool account observed at `confirmed` is not evidence for a strategy that requires
 * `finalized`, and vice versa: the weaker level can be reversed. Which level is acceptable
 * is a deployment risk decision, so it is configuration rather than a number baked into the
 * classifier.
 *
 * ## Why absence and malformation differ
 *
 * Absence means the deployment has not opted into commitment enforcement, and R46 then passes
 * every recorded commitment. A malformed value means the operator believed the policy was
 * active; refusing it with a sentence is the only way they find out it was not. Collapsing
 * the two would let `"Confirmed"` or `"confirmed "` silently disable the check.
 */
export type CommitmentPolicyOutcome =
  | { readonly ok: true; readonly level: "processed" | "confirmed" | "finalized" | null }
  | { readonly ok: false; readonly reason: string };

/** The levels R46 understands, weakest to strongest. */
const LEVELS = ["processed", "confirmed", "finalized"] as const;

/**
 * Parses the minimum commitment level.
 *
 * - absent / blank → `null` (no policy)
 * - one of the three levels → that level
 * - anything else → error naming the variable
 */
export function resolveCommitmentPolicy(raw: unknown): CommitmentPolicyOutcome {
  if (raw === undefined || raw === null) return { ok: true, level: null };

  if (typeof raw !== "string") {
    return {
      ok: false,
      reason: `AMBANG_MIN_COMMITMENT_LEVEL must be a string, got ${typeof raw}.`,
    };
  }

  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, level: null };

  const level = LEVELS.find((candidate) => candidate === trimmed);
  if (level === undefined) {
    return {
      ok: false,
      reason:
        "AMBANG_MIN_COMMITMENT_LEVEL must be one of: processed, confirmed, finalized. " +
        `Got "${trimmed}".`,
    };
  }

  return { ok: true, level };
}
