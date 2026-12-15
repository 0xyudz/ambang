/**
 * The runtime registry-trust check: the registry must be signed by a key the deployment trusts.
 *
 * ## Where this sits, and why not inside `classify`
 *
 * `classify` is pure and receives a parsed registry. It cannot know which public keys a
 * *deployment* trusts, because that is a fact about a running process, not about a document —
 * and a key read from the same repository as the registry would be rewritable by whoever
 * rewrote the registry (the Model 1 defect rejected in
 * `docs/PHASE_10_9_6_9_TRUST_ROOT_DECISION.md`).
 *
 * So the check runs here, at the application boundary, **before** `classify` is trusted:
 * `gateRun` verifies the anchor first, and only then asks whether the pool is one the engine
 * can calculate. The order matters. A classification computed from an untrusted registry is
 * not a weaker answer, it is the wrong question — every rule R01–R48 would faithfully confirm
 * a document nobody authorised.
 *
 * ## Why the failure is R49 and not a thrown error
 *
 * A refusal is a value the caller can render, and a reader who sees `registry-trust-unverified`
 * knows to provision a key rather than to re-capture evidence. `SimulationRefused` is the
 * use-case boundary's channel, so this module returns a `RunGate`-shaped refusal and the caller
 * raises it, exactly as `classify`'s refusals are raised.
 *
 * ## What this establishes, stated exactly
 *
 * That a key the deployment trusts signed a manifest naming the digest of the registry in hand.
 * It does **not** establish that the registry describes the chain (S2 needs a live read), and it
 * does not establish provider authenticity (see `source-identity.ts`). It removes one specific
 * attack: rewriting the registry and recomputing every digest inside it.
 */
import { verifyTrustedRegistry } from "../core/registry/trust-anchor.js";
import { keyStatusFor, manifestKeyStatus } from "../core/registry/key-revocation.js";
import { refusalOf } from "../core/registry/rules.js";
import type { Hasher } from "../core/hash/digest.js";
import type { RuleRefusal } from "../core/types/classification.js";
import type { Revocation } from "../core/registry/key-revocation.js";
import type { TrustedKey } from "../core/registry/trust-anchor.js";

/**
 * What the deployment supplies for the trust check.
 *
 * `manifest` and `trustedKeys` are `unknown`-adjacent on purpose: the manifest is parsed JSON
 * from disk and the keys come from environment configuration, so neither is a value this
 * module may assume. `verifySignature` is typed `unknown` because a caller can pass anything,
 * and `trust-anchor.ts` refuses a non-function by name rather than calling it.
 */
export type TrustConfig = {
  /** The parsed manifest beside the registry, or `null` when none is committed. */
  readonly manifest: unknown;
  /** The public keys the deployment trusts, from outside the repository. */
  readonly trustedKeys: readonly TrustedKey[];
  /**
   * Withdrawn keys, from a document provisioned outside the repository.
   *
   * Absent means "this deployment has provisioned no revocation list", which is a different
   * state from "a list exists and names nothing". Both behave identically here — no key is
   * refused for revocation — but the operator-facing difference matters and is reported by the
   * startup check rather than at the gate, because a gate refusal for an unprovisioned list
   * would make every run fail for a reason unrelated to the pool.
   */
  readonly revocations?: readonly Revocation[];
  /** ed25519 verification, or omitted to fail closed. */
  readonly verifySignature?: unknown;
};

export type TrustDecision =
  | { readonly ok: true; readonly keyId: string }
  | { readonly ok: false; readonly refusal: RuleRefusal };

/**
 * Verifies the registry against the deployment's trust anchor.
 *
 * Every absence is a refusal, and the detail says which input is missing so an operator is not
 * left guessing. A deployment that has not provisioned a key cannot authorize a run — which is
 * the intended state for a repository that commits no key, and the reason this is fail-closed
 * rather than "trust by default".
 *
 * ## Why revocation is checked after the signature and not before
 *
 * The signature check establishes *which key* signed, and a revocation list is keyed by
 * `keyId`. Checking revocation first would mean comparing a claimed `keyId` against the list
 * before proving the signature was made by that key's private half — so an attacker could
 * present a manifest claiming to be from a key that is *not* revoked and be told it is
 * unrevoked, without ever proving they hold it. The order below is: prove the signature, learn
 * the key id, then ask whether that key was withdrawn when it signed.
 */
export function verifyRegistryTrust(input: {
  readonly registry: unknown;
  readonly trust: TrustConfig;
  readonly hasher: Hasher;
}): TrustDecision {
  const outcome = verifyTrustedRegistry({
    manifest: input.trust.manifest,
    trustedKeys: input.trust.trustedKeys,
    verifySignature: input.trust.verifySignature,
    registry: input.registry,
    hasher: input.hasher,
  });

  if (!outcome.ok) return { ok: false, refusal: refusalFor(outcome.reason) };

  const revoked = manifestKeyStatus(input.trust.revocations ?? [], outcome.keyId, input.trust.manifest);
  if (revoked.status === "revoked") {
    return { ok: false, refusal: refusalFor(`key-revoked:${outcome.keyId}:${revoked.revokedAt}`) };
  }
  if (revoked.status === "unscoped") {
    return { ok: false, refusal: refusalFor(`key-revocation-unscoped:${outcome.keyId}`) };
  }

  return { ok: true, keyId: outcome.keyId };
}

/**
 * Whether the *evidence* an artifact records was captured under a key that has since been
 * withdrawn.
 *
 * Separate from `verifyRegistryTrust` because it answers a different question about a different
 * document. The registry manifest says "this registry is authorised". An evidence artifact says
 * "this account looked like this at this slot". A key withdrawn in March invalidates an April
 * capture while leaving a February capture with the meaning it had — that is T7's "pre-compromise
 * evidence stays verified for its slot", and it is why this cannot be folded into the gate above.
 *
 * Returns `null` when nothing is refused, so a caller chains it rather than branching on a
 * boolean that cannot express "why".
 */
export function evidenceRevocationRefusal(input: {
  readonly trust: TrustConfig;
  readonly keyId: string;
  readonly observedAt: unknown;
}): RuleRefusal | null {
  const status = keyStatusFor(input.trust.revocations ?? [], input.keyId, input.observedAt);

  if (status.status === "revoked") {
    return refusalFor(`evidence-key-revoked:${input.keyId}:${status.revokedAt}`);
  }
  if (status.status === "unscoped") {
    return refusalFor(`evidence-key-revocation-unscoped:${input.keyId}`);
  }

  return null;
}

/**
 * Maps a trust failure to a refusal with a reason a reader can act on.
 *
 * The reason carries the underlying detail, because the difference between "no key was
 * provisioned" and "the signature does not match" is the difference between a deployment
 * mistake and a possible attack. Collapsing them into one sentence would hide that.
 */
function refusalFor(detail: string): RuleRefusal {
  return refusalOf("R49", detail);
}
