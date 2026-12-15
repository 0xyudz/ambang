/**
 * R49 key revocation: what a withdrawn signing key means for evidence that key vouched for.
 *
 * ## The gap this closes, stated exactly
 *
 * `trust-anchor.ts` answers "did a trusted key sign this registry digest". It has no way to
 * express "that key was withdrawn", so a deployment had exactly one remedy for a compromised
 * key: delete it from `AMBANG_TRUSTED_REGISTRY_KEYS` and redeploy. That is not a revocation
 * mechanism, it is a reconfiguration, and it fails in two directions:
 *
 *   - It cannot distinguish *when* the key was withdrawn, so evidence the key signed after the
 *     compromise is indistinguishable from evidence it signed before. Measured against the
 *     contract's failure case F-4, that means the revocation does not revoke: an attacker who
 *     holds the key re-presents post-compromise evidence and every existing check passes.
 *   - It is silent. Nothing in the product says "this key was withdrawn"; the registry simply
 *     stops verifying, which reads as a corrupted manifest rather than as a decision.
 *
 * ## Why the revocation list cannot live in the registry
 *
 * The whole point of the trust anchor is that the protected document cannot vouch for itself.
 * A revocation list inside `registry.json` is written by whoever wrote `registry.json`, so the
 * attacker who rewrites the registry also deletes their own revocation. The list is therefore a
 * **separate document**, provisioned through the same out-of-band channel as the public keys
 * (see `docs/PHASE_10_9_6_9_TRUST_ROOT_DECISION.md` A-Q4). This module never reads it from the
 * tree; the caller supplies it, exactly as it supplies `trustedKeys`.
 *
 * ## The semantics, and the choice this module refuses to make silently
 *
 * A revocation names a `keyId`, the instant it took effect (`revokedAt`), and why. Given an
 * artifact's own `observedAt`, the answer is:
 *
 *   - observed **strictly before** `revokedAt` — the key was valid when the observation was
 *     made, so the evidence keeps the meaning it had. This is the "pre-compromise evidence
 *     stays verified for its slot" half of T7, and it is the half that makes revocation a
 *     scoped decision rather than a blanket deletion.
 *   - observed **at or after** `revokedAt` — refused. An attacker holding the key could have
 *     produced this, and there is no way to tell them apart from the operator.
 *   - `observedAt` absent or not a strict instant — refused. The comparison is the whole
 *     decision, so a record that cannot be placed in time cannot be given the benefit of the
 *     doubt. This is the fail-closed branch and it is the one that matters: defaulting an
 *     unparseable timestamp to "before" would silently authorise everything.
 *
 * ## Why `revokedAt` is an instant and not a slot
 *
 * The contract's preferred option (RA-D7 (a)) binds revocation to an **effective slot**, and
 * this module does not implement that. It cannot: a slot comparison needs a trusted *current*
 * slot, and the deployment has none — that is decision TR-D6, still `BLOCKED`. Implementing
 * slot semantics against an untrusted clock would be worse than implementing instants, because
 * it would look like the stronger guarantee while resting on a value an attacker supplies.
 *
 * So this is RA-D7 option **(b)**: revocation applies from a declared instant. It is strictly
 * better than option (c) "no revocation" and honestly weaker than (a). The residual is named in
 * the final report rather than implied away: an instant is comparable against an artifact's own
 * `observedAt`, which is a value the capture wrote, so an attacker who can rewrite an artifact
 * can also move its timestamp to before the revocation. What stops that is R13-R15: the artifact
 * digest is fixed by the registry, so moving the timestamp breaks the digest. The two controls
 * are therefore complementary, and neither is sufficient alone.
 */
import { isDigest, isRecord, unknownKeyOf } from "./guards.js";
import { isStrictInstant } from "../time/strict-instant.js";

/** The only revocation-list schema this contract reads. */
export const REVOCATION_SCHEMA = "ambang/registry-revocations/v1";

/** Every key a revocation list may carry. An unknown key is refused, not ignored. */
export const REVOCATION_LIST_KEYS = ["schema", "revocations"] as const;

/** Every key one revocation may carry. */
export const REVOCATION_KEYS = ["keyId", "revokedAt", "reason", "supersedes"] as const;

/**
 * One withdrawn key.
 *
 * `supersedes` is the `keyId` this key replaced, or `null`. It records rotation order so an
 * operator can read the list as a history rather than a set, and it is *not* consulted by any
 * decision below — a rotation chain that could authorise something would be a second trust
 * path, and the point of this module is that there is exactly one.
 */
export type Revocation = {
  readonly keyId: string;
  readonly revokedAt: string;
  readonly reason: string;
  readonly supersedes: string | null;
};

/** A parsed revocation list, or the sentence saying why this is not one. */
export type RevocationList =
  | { readonly ok: true; readonly revocations: readonly Revocation[] }
  | { readonly ok: false; readonly reason: string };

/**
 * Parses a revocation list.
 *
 * Strict in the same way `manifestShapeOf` is strict: an unknown key is a refusal, because a
 * field this contract does not read is a field an operator believed was doing something. A
 * list carrying `{"keyId": "...", "revoked": true}` — a plausible spelling that this contract
 * does not honour — must not parse as a list that revokes nothing.
 */
export function revocationListOf(raw: unknown): RevocationList {
  if (!isRecord(raw)) return no("revocation-list-malformed");
  if (raw.schema !== REVOCATION_SCHEMA) return no("revocation-list-schema-unsupported");

  const unknownKey = unknownKeyOf(raw, REVOCATION_LIST_KEYS);
  if (unknownKey !== null) return no(`revocation-list-unknown-key:${unknownKey}`);

  if (!Array.isArray(raw.revocations)) return no("revocations-not-an-array");

  const revocations: Revocation[] = [];
  for (const [index, entry] of raw.revocations.entries()) {
    const parsed = revocationOf(entry, index);
    if (!parsed.ok) return parsed;
    revocations.push(parsed.revocation);
  }

  return { ok: true, revocations };
}

/** One entry, or the refusal naming its index so an operator can find it. */
function revocationOf(
  entry: unknown,
  index: number,
): { readonly ok: true; readonly revocation: Revocation } | { readonly ok: false; readonly reason: string } {
  if (!isRecord(entry)) return no(`revocation-malformed:${index}`);

  const unknownKey = unknownKeyOf(entry, REVOCATION_KEYS);
  if (unknownKey !== null) return no(`revocation-unknown-key:${index}:${unknownKey}`);

  const fields = fieldsOf(entry, index);
  if (fields.ok === false) return fields;

  return { ok: true, revocation: fields.revocation };
}

/**
 * The five signed fields of one revocation.
 *
 * Split from `revocationOf` so the envelope checks (is this an object, does it carry a key this
 * contract does not read) are separate from the field checks. That is the same split
 * `manifest-shape.ts` makes and for the same reason: "this is not a revocation" and "this
 * revocation is missing its instant" send an operator to different places.
 */
function fieldsOf(
  entry: Readonly<Record<string, unknown>>,
  index: number,
): { readonly ok: true; readonly revocation: Revocation } | { readonly ok: false; readonly reason: string } {
  const keyId = entry.keyId;
  if (typeof keyId !== "string" || keyId === "") return no(`revocation-key-id-missing:${index}`);

  const revokedAt = entry.revokedAt;
  if (!isStrictInstant(revokedAt)) return no(`revocation-instant-invalid:${index}`);

  const reason = entry.reason;
  if (typeof reason !== "string" || reason === "") return no(`revocation-reason-missing:${index}`);

  const supersedes = supersedesOf(entry.supersedes, index);
  if (supersedes.ok === false) return supersedes;

  return { ok: true, revocation: { keyId, revokedAt, reason, supersedes: supersedes.value } };
}

/**
 * The `supersedes` field: a non-empty key id, or `null`.
 *
 * Split out of `revocationOf` because the parent had grown past the repository's complexity
 * limit. The split is not cosmetic: this is the one field of a revocation that is *optional*,
 * and giving it its own function makes the "absent is legal, empty string is not" rule readable
 * in one place instead of buried among five required-field checks.
 */
function supersedesOf(
  raw: unknown,
  index: number,
): { readonly ok: true; readonly value: string | null } | { readonly ok: false; readonly reason: string } {
  if (raw === null) return { ok: true, value: null };
  if (typeof raw !== "string" || raw === "") return no(`revocation-supersedes-invalid:${index}`);

  return { ok: true, value: raw };
}

/**
 * What a revocation list says about one key's use for one observation.
 *
 * Three outcomes, and the third is the one that matters:
 *
 *   - `not-revoked` — no entry names the key, or the observation predates its revocation.
 *   - `revoked` — the observation is at or after the instant the key was withdrawn.
 *   - `unscoped` — the observation cannot be placed in time, so no comparison is possible.
 *
 * `unscoped` is distinct from `revoked` because they send an operator to different remedies: a
 * revoked key needs a new key and a recapture, an unscoped observation needs a capture that
 * recorded its timestamp. Collapsing them would make the second look like the first.
 */
export type KeyStatus =
  | { readonly status: "not-revoked" }
  | { readonly status: "revoked"; readonly revokedAt: string; readonly reason: string }
  | { readonly status: "unscoped"; readonly reason: string };

/**
 * Decides one key's status for one observation.
 *
 * `observedAt` is the artifact's own recorded instant, not the classification's `asOf`. That is
 * deliberate: the question is "was the key valid when this was captured", and `asOf` is when we
 * are asking. Using `asOf` would make every historical artifact look post-revocation the moment
 * a key was withdrawn, which would revoke the past rather than the key.
 *
 * When several entries name the same key, the **earliest** `revokedAt` wins. A later duplicate
 * cannot un-revoke a key by being listed second; the operator who wants a key back removes the
 * entry deliberately, in a document they sign.
 */
export function keyStatusFor(
  revocations: readonly Revocation[],
  keyId: string,
  observedAt: unknown,
): KeyStatus {
  const entries = revocations.filter((entry) => entry.keyId === keyId);
  if (entries.length === 0) return { status: "not-revoked" };

  const earliest = entries.reduce((left, right) => (left.revokedAt <= right.revokedAt ? left : right));

  if (!isStrictInstant(observedAt)) {
    return { status: "unscoped", reason: "observation carries no strict instant to compare" };
  }

  // Strictly before: the key was valid when the observation was made. At or after: refused.
  // `>=` rather than `>` because a capture at exactly the revocation instant cannot be
  // distinguished from one the attacker made immediately afterwards, and the ambiguity
  // resolves against the attacker.
  return Date.parse(observedAt) < Date.parse(earliest.revokedAt)
    ? { status: "not-revoked" }
    : { status: "revoked", revokedAt: earliest.revokedAt, reason: earliest.reason };
}

/**
 * The revocation entry a manifest's signing key is subject to, if any.
 *
 * Separated from `keyStatusFor` because the manifest is not an artifact: it has `signedAt`, not
 * `observedAt`, and its instant is inside the signed payload. A caller that passed a manifest to
 * `keyStatusFor` would get `unscoped` and read it as "no revocation", which is the wrong
 * direction to fail in for the one document that authorises the registry.
 */
export function manifestKeyStatus(
  revocations: readonly Revocation[],
  keyId: string,
  manifest: unknown,
): KeyStatus {
  return keyStatusFor(revocations, keyId, signedAtOf(manifest));
}

/** The manifest's signed `signedAt`, or `null` when it carries none. */
function signedAtOf(manifest: unknown): string | null {
  if (!isRecord(manifest)) return null;
  const signedAt = manifest.signedAt;

  return isStrictInstant(signedAt) ? signedAt : null;
}

/**
 * Whether a parsed list is internally coherent.
 *
 * Two things are checked, and both are operator mistakes rather than attacks: a duplicate
 * `keyId` (the earliest wins, so the later entry is dead weight an operator will misread), and a
 * `supersedes` naming a key that is not itself revoked (a rotation whose predecessor is still
 * live, which means the old key was never actually withdrawn).
 *
 * These are reported as a list rather than a refusal so the operator sees every problem at once
 * instead of fixing one per deploy.
 */
export function revocationProblems(revocations: readonly Revocation[]): readonly string[] {
  const problems: string[] = [];
  const seen = new Set<string>();

  for (const entry of revocations) {
    if (seen.has(entry.keyId)) problems.push(`duplicate revocation for ${entry.keyId}`);
    seen.add(entry.keyId);
  }

  for (const entry of revocations) {
    if (entry.supersedes !== null && !seen.has(entry.supersedes)) {
      problems.push(`${entry.keyId} supersedes ${entry.supersedes}, which is not revoked`);
    }
  }

  return problems;
}

/** Re-exported so a caller validating a key id does not import two modules for one regex. */
export { isDigest };

function no(reason: string): { readonly ok: false; readonly reason: string } {
  return { ok: false, reason };
}
