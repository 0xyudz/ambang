/**
 * The registry trust anchor: a signed manifest that binds the committed registry to a key
 * the deployment trusts, and the exact conditions under which that binding counts.
 *
 * ## The defect this closes, stated precisely
 *
 * Phase 3.12 §4.7 (H1) measured that a registry and its artifacts can be fabricated
 * **together**. Every rule R01–R48 compares committed bytes to other committed bytes, so a
 * forger who rewrites `data/registry/registry.json`, recomputes every artifact digest and
 * rewrites the evidence records produces a document that passes all 48 rules. The digest in
 * the authorization (`registryHash`) then binds the run to a registry nobody vouched for.
 *
 * A hash cannot fix this. Adding another hash to the same file is the same self-agreement
 * defect one level down: the forger recomputes it too. The only thing that breaks the
 * circle is a **signature by a key whose public half the attacker cannot change**, because
 * that half is not in the file being protected.
 *
 * ## What this module is, and what it deliberately is not
 *
 * It is the *verification contract*: given a manifest, a set of trusted public keys, and a
 * signature verifier, decide whether the manifest authorises a registry digest. It is pure
 * — no filesystem, no `node:crypto`, no clock — so the same check runs in the runtime, in
 * the promotion script, and in a test, and none of them can drift from the others.
 *
 * It is **not** a key store. Where the public keys come from is the deployment's decision
 * and is the whole of the security: a public key committed in this repository would be
 * rewritable by the same attacker who rewrites the registry, and would add a signature
 * without adding a defence (`docs/PHASE_10_9_6_9_TRUST_ROOT_DECISION.md`, Model 1 —
 * rejected). The caller supplies them; this module never reads them from the tree.
 *
 * It is also not a *provider authenticity* claim. A valid manifest says "the operator who
 * holds this key authorised this registry digest". It says nothing about whether the RPC
 * that served the captured bytes was honest. See `source-identity.ts`.
 *
 * ## Why the verifier is injected
 *
 * ed25519 needs real curve arithmetic. `core/` may not import `@noble/curves` (or any SDK),
 * and must run unchanged in the browser, the offline verifier and a unit test. So the
 * primitive arrives as a function, exactly as the PDA deriver does for R42–R44, and a
 * caller that supplies nothing fails closed instead of silently skipping the check.
 *
 * ## Why parsing lives in `manifest-shape.ts`
 *
 * Deciding what a manifest *is* and deciding whether its signature *counts* are two
 * questions, and only the second is about cryptography. The split also keeps each module
 * inside the repository's size limits without truncating the reasoning above.
 */
import { canonicalize } from "../hash/canonicalize.js";
import { digestWith } from "../hash/digest.js";
import { isRecord } from "./guards.js";
import { MANIFEST_SCHEMA, manifestShapeOf, payloadOf } from "./manifest-shape.js";

export { MANIFEST_SCHEMA };

/** The prefix on the signed message, so a signature cannot be replayed as another protocol's. */
const DOMAIN = "ambang/registry-manifest/v1\n";

/** A 32-byte public key as lowercase hex. */
const PUBLIC_KEY_HEX = /^[0-9a-f]{64}$/;

/**
 * One public key the deployment trusts, and the name the manifest must use to select it.
 *
 * `keyId` is a label, not a secret and not a proof: it only says *which* configured key the
 * signature claims to be from. The binding is `publicKeyHex`, and it must have arrived from
 * outside the repository for this to mean anything.
 */
export type TrustedKey = {
  readonly keyId: string;
  readonly publicKeyHex: string;
};

/**
 * Verifies one ed25519 signature over one UTF-8 message, or answers `false`.
 *
 * Deliberately total and boolean-returning: a verifier that threw would make a malformed
 * key indistinguishable from a bad signature at the call site, and those need different
 * sentences. Returning `false` collapses them into "not verified", which is the only
 * reading a caller may act on.
 */
export type SignatureVerifier = (
  message: string,
  signatureHex: string,
  publicKeyHex: string,
) => boolean;

/** What a valid manifest establishes. */
export type TrustEstablished = {
  readonly registryDigest: string;
  readonly keyId: string;
  readonly previousManifestDigest: string | null;
};

/** A verified manifest, or the sentence saying why it is not one. */
export type TrustOutcome =
  | ({ readonly ok: true } & TrustEstablished)
  | { readonly ok: false; readonly reason: string };

export type ManifestInput = {
  readonly manifest: unknown;
  readonly trustedKeys: readonly TrustedKey[];
  readonly verifySignature: unknown;
};

/**
 * The signature check alone: is this manifest a well-formed, validly signed statement?
 *
 * Every branch below is a distinct failure with a distinct sentence, because they send an
 * operator to different places: an empty anchor is a deployment misconfiguration, an
 * unknown `keyId` is a rotation that has not been rolled out, and a bad signature is either
 * a corrupted file or an unauthorised edit. Merging them would hide which.
 */
export function verifyRegistryManifest(input: ManifestInput): TrustOutcome {
  // The anchor's presence is checked **before** the manifest's shape, because "you have
  // provisioned no key" and "your manifest file is not a manifest" are different jobs: the
  // first is a deployment that has not been configured, the second is a file that is wrong.
  // Reporting an absent anchor as `manifest-malformed` would send an operator to inspect a
  // file when what they need to do is provision a key.
  //
  // The empty anchor is reported ahead of a missing verifier for the same reason: a deployment
  // with neither has provisioned nothing, and "provision a key" is the actionable sentence.
  if (input.trustedKeys.length === 0) return no("trust-anchor-empty");
  if (typeof input.verifySignature !== "function") return no("no-signature-verifier");

  const shape = manifestShapeOf(input.manifest);
  if (!shape.ok) return shape;

  const key = input.trustedKeys.find((candidate) => candidate.keyId === shape.keyId);
  if (key === undefined) return no(`key-untrusted:${shape.keyId}`);
  if (!PUBLIC_KEY_HEX.test(key.publicKeyHex)) return no(`key-malformed:${shape.keyId}`);

  const message = signedMessageOf(shape.payload);
  if (!safeVerify(input.verifySignature, message, shape.signature, key.publicKeyHex)) {
    return no(`signature-invalid:${shape.keyId}`);
  }

  return {
    ok: true,
    registryDigest: shape.registryDigest,
    keyId: shape.keyId,
    previousManifestDigest: shape.previousManifestDigest,
  };
}

export type TrustedRegistryInput = ManifestInput & {
  readonly registry: unknown;
  readonly hasher: unknown;
};

/**
 * The full check: a valid manifest, **and** the registry it authorises is the one in hand.
 *
 * Two independent facts, and both must hold. A valid signature over a digest that does not
 * match the registry in hand is an operator authorising a different revision — which is a
 * refusal, not a pass, because the bytes being classified are not the bytes that were
 * signed. This is the comparison that makes a rewritten registry detectable even though
 * every digest inside it is self-consistent.
 */
export function verifyTrustedRegistry(input: TrustedRegistryInput): TrustOutcome {
  const manifest = verifyRegistryManifest(input);
  if (!manifest.ok) return manifest;

  const actual = registryDigestOf(input.hasher, input.registry);
  if (actual === null) return no("registry-not-canonicalisable");
  if (actual !== manifest.registryDigest) {
    return no(`registry-digest-mismatch:${manifest.registryDigest}`);
  }

  return manifest;
}

/** The exact text that is signed: a domain prefix, then the canonical payload. */
function signedMessageOf(payload: Readonly<Record<string, unknown>>): string {
  return `${DOMAIN}${canonicalize(payload)}`;
}

/**
 * The manifest body a signer must sign, and the message it must sign.
 *
 * Exported so the promotion script cannot invent its own encoding. A signer that
 * canonicalised differently, or that signed the payload *with* the signature field, would
 * produce a manifest this module refuses — safe, but only after an operator has been told
 * their fresh signature is invalid, which reads as a broken key.
 *
 * `previousManifestDigest` is part of the payload, so the chain is signed too: an attacker
 * cannot re-point a manifest at a different predecessor without invalidating it.
 */
export function buildRegistryManifest(fields: {
  readonly registryDigest: string;
  readonly registryVersion: string;
  readonly signedAt: string;
  readonly previousManifestDigest: string | null;
  readonly keyId: string;
}): { readonly payload: Readonly<Record<string, unknown>>; readonly message: string } {
  const payload: Readonly<Record<string, unknown>> = {
    schema: MANIFEST_SCHEMA,
    registryDigest: fields.registryDigest,
    registryVersion: fields.registryVersion,
    signedAt: fields.signedAt,
    previousManifestDigest: fields.previousManifestDigest,
    keyId: fields.keyId,
  };

  return { payload, message: signedMessageOf(payload) };
}

/** The digest of a manifest's signed body, which is what the next manifest chains to. */
export function manifestDigest(hasher: unknown, manifest: unknown): string | null {
  if (!isRecord(manifest)) return null;

  return registryDigestOf(hasher, payloadOf(manifest));
}

/** `canonicalize` throws on values it cannot serialize, so the call is guarded. */
function registryDigestOf(hasher: unknown, registry: unknown): string | null {
  if (typeof hasher !== "function") return null;

  try {
    return digestWith(hasher as (input: string) => string, registry);
  } catch {
    return null;
  }
}

/** A verifier that throws is a verifier that did not verify. */
function safeVerify(verifier: unknown, message: string, signatureHex: string, publicKeyHex: string): boolean {
  try {
    return (verifier as SignatureVerifier)(message, signatureHex, publicKeyHex) === true;
  } catch {
    return false;
  }
}

function no(reason: string): { readonly ok: false; readonly reason: string } {
  return { ok: false, reason };
}
