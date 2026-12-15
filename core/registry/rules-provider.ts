/**
 * R47 (P2-e) — approved-provider enforcement, inside the classifier.
 *
 * ## The hard constraint this rule is written around
 *
 * Provider identity — cluster, genesis hash, endpoint host — is a property of a *capture*,
 * not of an account. The classifier reads `data/evidence/<id>.json`, which the promotion step
 * copies from a capture artifact. Before this phase the artifact carried no `sourceIdentity`
 * at all, so the rule could only fail closed. `buildArtifact` now writes the field, the
 * artifact's digest covers it, and R15 has already compared that digest to the registry's
 * record by the time this rule runs. So the value this rule reads cannot be edited after
 * promotion without breaking R15 — which is the only sense in which it is trustworthy.
 *
 * ## What an approved-host match does **not** establish
 *
 * It establishes that the evidence **declares** an endpoint on the approved list. It does not
 * establish that the bytes came from that endpoint. The declaration was written by the capture
 * tool from a configured value; a caller who can write the artifact writes any host into it,
 * and no offline artefact can carry a signature that says otherwise. This rule is an
 * **endpoint policy** — a narrowing of what the operator will accept — and the refusal detail
 * says "endpoint" rather than "provider" so a reader is never told more than was checked.
 *
 * The measured claim a capture *can* make is the genesis hash the node answered, and that is
 * checked by R14/R15's digest binding and by `cluster-genesis` in the verifier. It proves the
 * cluster. It does not name the provider either.
 *
 * ## Why a policy in force with no recorded endpoint fails closed
 *
 * The alternative — treating "no endpoint recorded" as "endpoint acceptable" — is the exact
 * defect this rule exists to prevent. A deployment that asks for approved endpoints and gets
 * evidence that names none has not established anything, and passing it would make the policy
 * decorative.
 */
import { refusalOf } from "./rules.js";
import { passed, stopped } from "./guards.js";
import { canonicalSourceIdentityOf } from "./source-identity.js";
import type { Stage } from "./guards.js";
import type { LayoutContext } from "../types/registry.js";

/**
 * R47: the artifact's declared endpoint is on the deployment's approved list.
 *
 * Runs after R15, beside R46. It reads the policy from the hashed registry so the approved set
 * is bound to `registryHash` and cannot differ between two runs that share a digest.
 */
export function checkProviderApproval(context: LayoutContext): Stage<LayoutContext> {
  if (context.evidence.kind !== "pool-selector") return passed(context);

  const approved = approvedProvidersOf(context.registry.approvedProviders);
  if (approved === "absent") return passed(context);
  if (approved === "invalid") return stopped(refusalOf("R47", "approved-providers-malformed"));

  const endpoint = declaredEndpointOf(context.artifact);
  if (endpoint === null) {
    // A policy is in force and the artifact cannot say where it came from. Failing closed
    // is the only reading that does not make the policy decorative.
    return stopped(refusalOf("R47", "provider-not-recorded"));
  }

  if (!approved.some((entry) => matches(endpoint, entry))) {
    return stopped(refusalOf("R47", `provider-not-approved:${endpoint}`));
  }

  return passed(context);
}

/**
 * The approved set, or why there is none to apply.
 *
 * An empty array is treated as "absent", matching the freshness map's convention: a
 * deployment that has not listed anyone has not opted in. A non-array, or an array with a
 * non-string or blank member, is `invalid` — a policy that cannot be read must not degrade
 * into "no policy".
 */
function approvedProvidersOf(value: unknown): readonly string[] | "absent" | "invalid" {
  if (value === undefined || value === null) return "absent";
  if (!Array.isArray(value)) return "invalid";
  if (value.length === 0) return "absent";

  const entries: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") return "invalid";
    const trimmed = entry.trim();
    if (trimmed === "") return "invalid";
    entries.push(trimmed);
  }

  return entries;
}

/**
 * The endpoint the artifact declares, or `null` when it declares none.
 *
 * Read through the canonical validator rather than by reaching for a field, so an artifact
 * carrying an *unredacted* endpoint — the shape that would leak a provider key if it were ever
 * printed — is treated as having no usable endpoint instead of being matched against the
 * allow-list. Returning `null` rather than `""` keeps "no endpoint" distinct from "an endpoint
 * named ''", which the policy must refuse.
 */
function declaredEndpointOf(artifact: Readonly<Record<string, unknown>>): string | null {
  const identity = canonicalSourceIdentityOf(artifact.sourceIdentity);

  return identity === null ? null : identity.endpointHost;
}

/**
 * Whether `endpoint` is the approved `entry`, by exact match or host suffix.
 *
 * The suffix rule lets an approved `api.mainnet-beta.solana.com` cover the recorded
 * `https://api.mainnet-beta.solana.com`. It does not let a shorter string match a longer
 * host: the comparison requires the endpoint to end with the entry *and* the character
 * before it to be a separator, so `evil-api.mainnet-beta.solana.com` cannot match
 * `api.mainnet-beta.solana.com`.
 *
 * ## The known limitation: a recorded port defeats the suffix rule
 *
 * A recorded `api.example.com:8899` does **not** end with `api.example.com`, so the suffix
 * rule cannot match it and the entry must be approved as the exact string `api.example.com:8899`.
 * Stripping a port here would be a second parsing rule with its own failure modes, and the
 * failure direction as written is a refusal, which is the safe one. This is documented rather
 * than fixed because a fix would need a decision about which port forms are equivalent.
 */
function matches(endpoint: string, entry: string): boolean {
  if (endpoint === entry) return true;
  if (!endpoint.endsWith(entry)) return false;

  const boundary = endpoint[endpoint.length - entry.length - 1];

  return boundary === "/" || boundary === ".";
}
