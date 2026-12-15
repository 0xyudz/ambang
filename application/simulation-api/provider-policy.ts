/**
 * P2-e — resolving the approved-provider list from the deployment environment.
 *
 * ## Why a comma-separated variable rather than a JSON file
 *
 * A deployment already carries its configuration as environment variables, and a list of
 * hostnames is small and stable enough for one. A file would add a second place a
 * misconfiguration could hide. The variable is parsed strictly: a blank member is a mistake
 * (`"a,,b"` is not a list of two), and an empty variable is "no policy".
 *
 * ## Why absence and malformation differ
 *
 * Absence means the deployment has not opted into provider approval, and R47 then passes
 * every provider. A malformed value means the operator believed the policy was active, and
 * refusing it with a sentence is the only way they find out it was not. Collapsing the two
 * would let a typo silently disable the check.
 */
export type ProviderPolicyOutcome =
  | { readonly ok: true; readonly providers: readonly string[] | null }
  | { readonly ok: false; readonly reason: string };

/**
 * Parses the approved-provider list.
 *
 * - absent / blank → `null` (no policy)
 * - comma-separated non-blank hosts → that list
 * - any blank member, or a non-string value → error
 */
export function resolveProviderPolicy(raw: unknown): ProviderPolicyOutcome {
  if (raw === undefined || raw === null) return { ok: true, providers: null };

  if (typeof raw !== "string") {
    return {
      ok: false,
      reason: `AMBANG_APPROVED_PROVIDERS must be a comma-separated string, got ${typeof raw}.`,
    };
  }

  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, providers: null };

  const members = trimmed.split(",").map((member) => member.trim());
  if (members.some((member) => member === "")) {
    return {
      ok: false,
      reason:
        "AMBANG_APPROVED_PROVIDERS has an empty entry; a list must not contain a blank " +
        `provider. Got "${trimmed}".`,
    };
  }

  return { ok: true, providers: members };
}
