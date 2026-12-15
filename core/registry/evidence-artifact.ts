/**
 * Turning one `getAccountInfo` answer into the artifact the registry contract reads.
 *
 * ## Why this is `core/` and not the adapter
 *
 * The adapter owns the socket: it knows about headers, deadlines and HTTP status
 * codes. What it must **not** own is the shape of the artifact, because that shape
 * is R13–R19 of the contract and the contract is pure. Splitting the two this way
 * means the normalisation can be tested against a literal JSON body with no
 * server, no network and no clock — which is the only way a capture tool can be
 * shown to be deterministic.
 *
 * ## The tuple, and why recording it verbatim is a defect
 *
 * A `getAccountInfo` call with `{encoding:"base64"}` returns
 * `result.value.data` as `[base64, "base64"]`. R17 requires `value.data` to be a
 * **string** (`rules-artifact.ts:107`), so an artifact stored exactly as the RPC
 * replied is refused `R17 artifact-response-malformed`. Phase 10.3 measured this.
 * The normalisation to element zero is therefore a requirement of the contract,
 * not a convenience.
 *
 * A bare string is also accepted, because a fixture or a differently-configured
 * node may supply one and both carry the same claim.
 *
 * ## What is deliberately dropped
 *
 * `rentEpoch` is not copied. The RPC emits it as a `u64`, and for a rent-exempt
 * account that value is `18446744073709551615`; `JSON.parse` silently rounds it to
 * `18446744073709552000` because a double cannot hold 64 bits. Recording the
 * rounded number would be recording a value the chain never held, and the field
 * feeds no rule. It is omitted rather than faked.
 *
 * ## What this does not claim
 *
 * That the bytes are what the chain holds. This function normalises a value it was
 * handed. Whether that value came from a real node is the H1 residual, and no
 * amount of normalisation closes it.
 */
import { decodeBase64, hexPrefix } from "./account-bytes.js";
import { isRecord } from "./guards.js";
import type { CanonicalSourceIdentity } from "./source-identity.js";

/** The number of leading bytes an Anchor discriminator occupies. Matches R23. */
const DISCRIMINATOR_BYTES = 8;

/** The wire encoding this module understands. Anything else is malformed. */
const BASE64_ENCODING = "base64";

/** The artifact schema tag the repository's fixtures already use. */
const ARTIFACT_SCHEMA = "evidence/v1";

/** One account as the RPC described it, with the request that produced it. */
export type AccountObservation = {
  /** The address that was asked for. Echoed from the request, never from the reply. */
  readonly address: string;
  /** The cluster the request was declared against. */
  readonly cluster: string;
  readonly owner: string;
  /** Base64 text exactly as the node spelled it. R35 hashes this string. */
  readonly data: string;
  /** The node's own `space` field, or `null` when it did not send one. */
  readonly space: number | null;
  readonly lamports: number | null;
  readonly executable: boolean | null;
  /** `result.context.slot`, or `null` when absent. Not part of any rule. */
  readonly slot: number | null;
};

/** What the caller asked for. Both fields are recorded, not inferred. */
export type ObservationRequest = {
  readonly address: string;
  readonly cluster: string;
};

/**
 * The two ways a reply can fail to describe an account.
 *
 * `absent` and `malformed` are different facts and must never collapse: a null
 * `value` is the node saying the account does not exist, while a `value` of the
 * wrong shape is a reply this code cannot read. Neither is a network failure, and
 * neither is a refusal the classifier ever sees.
 */
export type ObservationRead =
  | { readonly ok: true; readonly observation: AccountObservation }
  | { readonly ok: false; readonly kind: "absent" | "malformed"; readonly detail: string };

/** The metadata that turns an observation into a committed artifact. */
export type ArtifactMeta = {
  readonly id: string;
  readonly kind: string;
  readonly network: string;
  readonly commitment: string;
  /** A strict instant. R18 requires it to agree with the evidence record. */
  readonly observedAt: string;
  /**
   * Where the bytes came from, as the capture recorded it.
   *
   * ## Why this is on the artifact and not only on the record
   *
   * The record is not served to the classifier: `data/evidence/` holds artifacts, and
   * `data/capture-gen2/*.record.json` is read only by promotion. R47 asks about provenance at
   * run time, so the answer has to be in the bytes the classifier reads — otherwise the rule
   * can only fail closed, which is what it did before this field existed.
   *
   * ## Why putting it here is safe, and what it does not become
   *
   * The artifact's digest covers every field, and R15 compares that digest to the one the
   * registry records. So a provider name cannot be edited after promotion without breaking
   * R15. That makes the field *tamper-evident against later edits*; it does not make it
   * *authentic*. The value is still a declaration the capture tool wrote. R47 is an
   * approved-endpoint policy, not a proof of who served the bytes — see `source-identity.ts`
   * for the line between the two, and `rules-provider.ts` for how the refusal is worded.
   *
   * `undefined` omits the field entirely, which is what keeps this a compatible addition for
   * callers that build an artifact without one (legacy fixtures, verifier tests).
   */
  readonly sourceIdentity?: CanonicalSourceIdentity;
};

/**
 * Reads `result.value` out of a JSON-RPC body, or names why it could not.
 *
 * The `data` field is validated for **type**, not for base64 validity. A string
 * that is not base64 is a claim the node made and this code records it verbatim;
 * R17 is where it becomes a refusal, and the verifier is where it becomes a
 * failed check. Rejecting it here would destroy the evidence of what was said.
 */
export function observationOf(body: unknown, request: ObservationRequest): ObservationRead {
  const result = resultOf(body);
  if (result === null) return malformed("body has no result object");
  if (result.value === null) return { ok: false, kind: "absent", detail: "result.value is null" };
  if (!isRecord(result.value)) return malformed("result.value is not an object");

  const value = result.value;
  if (typeof value.owner !== "string" || value.owner === "") {
    return malformed("result.value.owner is not a non-empty string");
  }
  const data = dataTextOf(value.data);
  if (data === null) return malformed("result.value.data is not base64 text");

  return { ok: true, observation: observationFrom(value, request, data, slotOf(result.context)) };
}

function observationFrom(
  value: Readonly<Record<string, unknown>>,
  request: ObservationRequest,
  data: string,
  slot: number | null,
): AccountObservation {
  return {
    address: request.address,
    cluster: request.cluster,
    owner: value.owner as string,
    data,
    space: numberOrNull(value.space),
    lamports: numberOrNull(value.lamports),
    executable: typeof value.executable === "boolean" ? value.executable : null,
    slot,
  };
}

/**
 * Builds the artifact object. This is the value R14/R15 hash and R16–R19 read.
 *
 * `observedAt` is included rather than omitted. R18 allows it to be absent, but a
 * present timestamp is a second, independent statement of when the observation
 * happened — and R18 makes a disagreement between the two a named refusal instead
 * of a silent preference for one of them.
 */
export function buildArtifact(
  observation: AccountObservation,
  meta: ArtifactMeta,
): Record<string, unknown> {
  return {
    schema: ARTIFACT_SCHEMA,
    id: meta.id,
    kind: meta.kind,
    network: meta.network,
    observedAt: meta.observedAt,
    // Omitted entirely when the caller supplied none, rather than written as `null`. An
    // absent field is what makes "this artifact predates the source-identity contract"
    // distinguishable from "this artifact declares it has no source", and R47 reports the
    // two differently.
    ...(meta.sourceIdentity === undefined ? {} : { sourceIdentity: meta.sourceIdentity }),
    request: { address: observation.address, commitment: meta.commitment },
    response: { result: { context: { slot: observation.slot }, value: accountValueOf(observation) } },
  };
}

/**
 * The `response.result.value` the contract reads.
 *
 * Only the fields R17, R19 and R35 touch, plus `space`/`lamports`/`executable`
 * because they are what a reader uses to tell two observations of the same
 * account apart. All of them are covered by the digest, so any of them changing
 * between captures changes the artifact's identity — which is the intent.
 */
function accountValueOf(observation: AccountObservation): Record<string, unknown> {
  return {
    owner: observation.owner,
    data: observation.data,
    space: observation.space,
    lamports: observation.lamports,
    executable: observation.executable,
  };
}

/**
 * A measurement of a base64 payload, or the reason it could not be measured.
 *
 * Three outcomes rather than a nullable number, because "this is not base64" and
 * "this is too large for the decoder" are different facts and a `null` would make
 * them look identical in a report.
 */
export type PayloadMeasurement =
  | { readonly kind: "measured"; readonly byteLength: number; readonly discriminator: string | null }
  | { readonly kind: "undecodable" }
  | { readonly kind: "too-large"; readonly characters: number };

/**
 * The largest payload this repository's decoder can be handed without failing.
 *
 * ## Why a ceiling exists at all
 *
 * `decodeBase64` validates its input with a single regular expression, and V8's
 * regex engine recurses on the repeated group. Measured on Node 24: a 2 MB payload
 * decodes in ~200 ms, and a 4 MB payload throws `RangeError: Maximum call stack
 * size exceeded`. That is a property of the decoder, not of the data.
 *
 * ## Why this is a guard and not a fix
 *
 * The decoder is the contract's only decoder and R22/R23 depend on it agreeing with
 * itself everywhere. Changing it is a change to a rule's implementation, which this
 * phase is not authorised to make. So the ceiling is applied **here**, at the
 * capture boundary, and an oversized payload is reported by name instead of
 * crashing the run.
 *
 * ## Why it does not affect the six pools
 *
 * Every pool account measured in Phase 10.3 is 653–1544 bytes, three orders of
 * magnitude below the ceiling. The accounts that exceed it are **programdata**
 * accounts (1.7–13.3 MB), and those are never decoded: R35 hashes the base64 text
 * as text. A programdata payload has no Anchor discriminator and no layout `space`
 * to compare, so measuring one would be answering a question the contract never asks.
 */
export const MAX_MEASURABLE_CHARACTERS = 3_000_000;

/**
 * Measures a base64 payload: its decoded length and, when long enough, its
 * discriminator.
 *
 * Never throws. A payload above the ceiling, a payload that is not base64, and a
 * payload too short to carry a discriminator all return a value a caller can render.
 */
export function measurePayload(data: string): PayloadMeasurement {
  if (data.length > MAX_MEASURABLE_CHARACTERS) {
    return { kind: "too-large", characters: data.length };
  }

  const bytes = decodeBase64(data);
  if (bytes === null) return { kind: "undecodable" };

  return { kind: "measured", byteLength: bytes.length, discriminator: hexPrefix(bytes, DISCRIMINATOR_BYTES) };
}

/** The eight-byte discriminator of a base64 payload, or `null` if unmeasurable. */
export function discriminatorOf(data: string): string | null {
  const measurement = measurePayload(data);

  return measurement.kind === "measured" ? measurement.discriminator : null;
}

/** The decoded length of a base64 payload, or `null` if it cannot be measured. */
export function dataByteLengthOf(data: string): number | null {
  const measurement = measurePayload(data);

  return measurement.kind === "measured" ? measurement.byteLength : null;
}

/** The `result` of a JSON-RPC body, or `null` when the body is not that shape. */
function resultOf(body: unknown): Readonly<Record<string, unknown>> | null {
  if (!isRecord(body)) return null;

  return isRecord(body.result) ? body.result : null;
}

/**
 * The base64 text of `data`, accepting the tuple form, or `null`.
 *
 * A tuple whose second element names an encoding other than base64 is refused
 * rather than decoded: base58 text run through a base64 decoder produces bytes
 * that look plausible and are wrong, which is the worst possible outcome for a
 * measurement.
 */
function dataTextOf(data: unknown): string | null {
  if (typeof data === "string") return data;
  if (!Array.isArray(data)) return null;

  const [first, encoding] = data;
  if (typeof first !== "string") return null;
  if (encoding !== undefined && encoding !== BASE64_ENCODING) return null;

  return first;
}

function slotOf(context: unknown): number | null {
  if (!isRecord(context)) return null;

  return Number.isInteger(context.slot) ? (context.slot as number) : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function malformed(detail: string): ObservationRead {
  return { ok: false, kind: "malformed", detail };
}
