/**
 * The manifest's shape: what a signed statement has to look like before it can be verified.
 *
 * ## Why this is separate from `trust-anchor.ts`
 *
 * `trust-anchor.ts` answers "does this signature authorise this registry digest". That answer
 * has two halves, and only one of them is about cryptography. The other is *parsing*: is this
 * an object, is it this schema, does it carry a field this contract cannot sign, is each field
 * the right type. A module that did both would be two responsibilities and would drift past the
 * repository's size limits, which is how the split came about — but the split is right on its
 * own terms too.
 *
 * Keeping parsing here also means the refusal vocabulary is visible in one place. Every
 * `no("…")` below is a distinct sentence an operator acts on differently: an unknown key is a
 * manifest written for a newer contract, a malformed digest is a corrupted file, a missing
 * `keyId` is a signer that forgot a field. Collapsing them into "invalid manifest" would tell
 * a reader nothing.
 *
 * ## Why the payload is built by removal
 *
 * `payloadOf` returns everything except `signature`. That is the fail-closed direction: a field
 * added to the manifest later is signed by default rather than being silently unprotected. The
 * risk in a signature scheme is an unsigned field, not an extra one — and the unknown-key check
 * in `envelopeOf` already refuses a manifest carrying a key this contract cannot interpret, so
 * "by removal" cannot quietly widen the signed set to something the verifier ignores.
 *
 * ## What this module does not do
 *
 * It does not verify anything. It says what shape a manifest has; `trust-anchor.ts` decides
 * whether a signature over it counts. A caller that used this module alone would have parsed a
 * document, not authorised one.
 */
import { isDigest, isNonEmptyString, isRecord, unknownKeyOf } from "./guards.js";

/** The only manifest schema this contract reads. A different string is not this contract. */
export const MANIFEST_SCHEMA = "ambang/registry-manifest/v1";

/** Every key a manifest may carry. `signature` is the only one outside the signed payload. */
export const MANIFEST_KEYS = [
  "schema",
  "registryDigest",
  "registryVersion",
  "signedAt",
  "previousManifestDigest",
  "keyId",
  "signature",
] as const;

/** A 64-byte ed25519 signature as lowercase hex. */
export const SIGNATURE_HEX = /^[0-9a-f]{128}$/;

/** A manifest that passed every shape check, with its signed payload already extracted. */
export type ManifestShape = {
  readonly ok: true;
  readonly registryDigest: string;
  readonly keyId: string;
  readonly signature: string;
  readonly previousManifestDigest: string | null;
  readonly payload: Readonly<Record<string, unknown>>;
};

/** The shape, or the sentence saying why this is not a manifest. */
export type ShapeOutcome =
  | ManifestShape
  | { readonly ok: false; readonly reason: string };

/**
 * Parses one manifest.
 *
 * The order is: envelope, then fields. An object of the wrong schema is not this contract, so
 * there is nothing to say about its fields; reporting `registry-digest-malformed` for a
 * `foo/v1` document would send an operator to fix a field in a file that is the wrong kind of
 * file entirely.
 */
export function manifestShapeOf(manifest: unknown): ShapeOutcome {
  const envelope = envelopeOf(manifest);
  if (!envelope.ok) return envelope;

  const fields = fieldsOf(envelope.manifest);
  if (!fields.ok) return fields;

  return { ...fields, ok: true, payload: payloadOf(envelope.manifest) };
}

/** The envelope: an object, of this schema, with no key this contract cannot sign. */
function envelopeOf(
  manifest: unknown,
): { readonly ok: true; readonly manifest: Readonly<Record<string, unknown>> } | { readonly ok: false; readonly reason: string } {
  if (!isRecord(manifest)) return no("manifest-malformed");
  if (manifest.schema !== MANIFEST_SCHEMA) return no("schema-unrecognised");

  const unknown = unknownKeyOf(manifest, MANIFEST_KEYS);

  return unknown === null ? { ok: true, manifest } : no(`manifest-unknown-key:${unknown}`);
}

/** The signed fields, each checked once. */
function fieldsOf(
  manifest: Readonly<Record<string, unknown>>,
): ({ readonly ok: true } & Omit<ManifestShape, "ok" | "payload">) | { readonly ok: false; readonly reason: string } {
  const registryDigest = digestFieldOf(manifest);
  if (!registryDigest.ok) return registryDigest;

  const keyId = manifest.keyId;
  if (!isNonEmptyString(keyId)) return no("key-id-missing");

  const signature = manifest.signature;
  if (typeof signature !== "string" || !SIGNATURE_HEX.test(signature)) return no("signature-malformed");

  const previous = previousFieldOf(manifest);
  if (!previous.ok) return previous;

  return {
    ok: true,
    registryDigest: registryDigest.value,
    keyId,
    signature,
    previousManifestDigest: previous.value,
  };
}

/** The registry digest, or the refusal naming what is wrong with it. */
function digestFieldOf(
  manifest: Readonly<Record<string, unknown>>,
): { readonly ok: true; readonly value: string } | { readonly ok: false; readonly reason: string } {
  const value = manifest.registryDigest;

  return typeof value === "string" && isDigest(value) ? { ok: true, value } : no("registry-digest-malformed");
}

/** The chain link: `null` for a first manifest, or a digest naming the previous one. */
function previousFieldOf(
  manifest: Readonly<Record<string, unknown>>,
): { readonly ok: true; readonly value: string | null } | { readonly ok: false; readonly reason: string } {
  const value = manifest.previousManifestDigest;
  if (value === null) return { ok: true, value: null };

  return typeof value === "string" && isDigest(value) ? { ok: true, value } : no("chain-digest-malformed");
}

/**
 * Everything except `signature`.
 *
 * Exported because `manifestDigest` in `trust-anchor.ts` needs the same body: the digest a
 * successor manifest chains to is the digest of what was signed, not of the signature.
 */
export function payloadOf(manifest: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const rest: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(manifest)) {
    if (key !== "signature") rest[key] = value;
  }

  return rest;
}

function no(reason: string): { readonly ok: false; readonly reason: string } {
  return { ok: false, reason };
}
