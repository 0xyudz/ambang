/**
 * The capture record: what was asked, of whom, when, and what came back.
 *
 * ## Why a manifest rather than a bare artifact
 *
 * An artifact alone answers "what bytes did the node send". It does not answer the
 * three questions a verifier must ask before those bytes mean anything:
 *
 *   - which address was requested (R16 binds bytes to a pool through this)
 *   - which cluster the operator declared (a devnet account is not a mainnet fact)
 *   - when the observation happened (R18 and R38 both need an instant)
 *
 * A capture that recorded only the artifact would leave every one of those to a
 * human's memory. So each capture writes a **record** that names its artifact, and
 * the record is what a reviewer reads.
 *
 * ## Why the endpoint is not in the record
 *
 * `SOLANA_RPC_URL` frequently carries a provider key. The record keeps
 * `rpcEndpointClass` — the operator's declared cluster — and a redacted host, and
 * never the authenticated URL. A verifier does not need the URL: it needs the bytes
 * and the digest, and it re-checks the cluster against the declared name. Keeping
 * the URL would add a secret to a file whose whole purpose is to be shared.
 *
 * ## Why `sourceIdentity` is a separate field from `cluster`
 *
 * They answer different questions and one can be right while the other is wrong. A
 * capture against `mainnet-beta` through a proxy is a mainnet capture with a
 * different source identity. Collapsing them would make a proxy look like a
 * different chain, which is the confusion this field exists to prevent.
 *
 * `sourceIdentity` carries both the **declared** cluster and the **measured** genesis
 * hash, and `clusterAgreementOf` compares them. A record whose genesis hash names a
 * different network than the operator declared is refused: the declaration was wrong,
 * and every later comparison against it would inherit the error.
 *
 * ## What the digest proves, and what it does not
 *
 * `artifactDigest` is a hash over the artifact's canonical form. It proves the file
 * is the file the record describes. It proves **nothing** about who produced it: a
 * caller who can write both files produces a self-consistent pair. That is the H1
 * residual and it is stated in `verify-artifact.ts` as well, because a reader who
 * sees a matching hash needs to know what it does not mean.
 */
import { digestWith } from "../hash/digest.js";
import type { Hasher } from "../hash/digest.js";
import { isGenesisHashShaped, isTrustedGenesisHash } from "./genesis-proof.js";
import { isRecord } from "./guards.js";
import { sourceIdentityProblems } from "./source-identity.js";
import type { CanonicalSourceIdentity } from "./source-identity.js";

export type { CanonicalSourceIdentity } from "./source-identity.js";

/**
 * The manifest schema tag. Bumped only when the shape changes incompatibly.
 *
 * ## Why this is v2
 *
 * v1 had no `sourceIdentity.genesisHash`. A v1 record cannot prove which network it
 * came from — its `cluster-match` compared two copies of the operator's `--cluster`
 * flag. Adding a required field is an incompatible shape change, so v1 records are
 * **not** re-interpreted as v2: `isCaptureRecord` refuses them and the verifier says
 * so. They remain on disk in `data/capture/`, unmodified, and generation 2 lives in
 * `data/capture-gen2/`. See §7 of the retention policy.
 */
export const MANIFEST_SCHEMA = "evidence-capture/v2";

/**
 * The legacy generation, kept as a name so a verifier can say *which* generation it
 * found instead of calling every non-v2 file malformed.
 *
 * This is deliberately not a second accepted schema. Nothing here reads a v1 record
 * as evidence; the constant exists only so `captureRecordShapeOf` can distinguish a
 * file that predates the v2 contract from a file that is corrupt.
 */
export const LEGACY_MANIFEST_SCHEMA = "evidence-capture/v1";

/** What a file in an evidence directory is, as far as its schema tag can say. */
export type CaptureRecordShape = "v2" | "legacy-v1" | "malformed";

/** The two evidence kinds the registry contract consumes. */
export type EvidenceKind = "pool-selector" | "program-deployment";

/**
 * Where the bytes came from, in the operator's words. Never a credential.
 *
 * ## Why this is now an alias rather than its own shape
 *
 * The fields were declared here and validated nowhere, so the capture tool could write a
 * `sourceIdentity` that promotion and the classifier disagreed about. The canonical shape and
 * its validator now live in `source-identity.ts`, and this name is kept because it is the one
 * the capture record and its tests already use. One definition, one validator, three readers.
 *
 * The distinction the type cannot express — endpoint identity versus verified provider
 * identity — is documented in that module, because it is a distinction between *claims* and
 * no field can carry it.
 */
export type SourceIdentity = CanonicalSourceIdentity;

/** The request as it was actually sent, minus anything secret. */
export type RequestMetadata = {
  readonly method: "getAccountInfo";
  readonly address: string;
  readonly commitment: string;
  readonly encoding: "base64";
};

export type CaptureRecord = {
  readonly schema: string;
  readonly id: string;
  readonly kind: EvidenceKind;
  readonly network: string;
  /** A strict instant, written by the script from an injected clock. */
  readonly capturedAt: string;
  readonly observedAt: string;
  readonly sourceIdentity: SourceIdentity;
  readonly request: RequestMetadata;
  /** The bare file name of the artifact, relative to the capture directory. */
  readonly artifactPath: string;
  /** `sha256:<64 hex>` over the artifact's canonical form. */
  readonly artifactDigest: string;
  /** What the node said the account's owner is. `null` when it did not say. */
  readonly owner: string | null;
  /** The node's own `space` field, or `null`. Cross-checked against decoded length. */
  readonly space: number | null;
  /** The eight-byte discriminator as lowercase hex, or `null` when undecodable. */
  readonly discriminator: string | null;
  /** The decoded payload length, or `null` when the payload is not base64. */
  readonly dataByteLength: number | null;
  /**
   * `result.context.slot` as the node reported it, or `null` when it sent none.
   *
   * ## Why this is on the record as well as the artifact
   *
   * The slot is what makes an observation locatable on the chain: two captures of the same
   * account a minute apart have the same owner, space and discriminator, and only the slot
   * says which state the bytes are. It is **not** a freshness proof — a node can answer an
   * old slot, and R36 ages the record by `observedAt` for that reason. What it gives a human
   * is a pointer they can independently re-read.
   *
   * `null` is a measured absence, not a placeholder: it means the node's reply carried no
   * `context.slot`. Recording it as `0` would be inventing a location.
   */
  readonly slot: number | null;
};

export type RecordInput = {
  readonly id: string;
  readonly kind: EvidenceKind;
  readonly network: string;
  readonly capturedAt: string;
  readonly observedAt: string;
  readonly sourceIdentity: SourceIdentity;
  readonly request: RequestMetadata;
  readonly artifactPath: string;
  readonly owner: string | null;
  readonly space: number | null;
  readonly discriminator: string | null;
  readonly dataByteLength: number | null;
  /** `result.context.slot` as measured, or `null` when the reply carried none. */
  readonly slot: number | null;
};

/**
 * Builds the record for one captured artifact.
 *
 * The digest is computed **here**, from the artifact that is about to be written, so
 * the two cannot drift: there is no path where a record is built from one value and
 * the artifact written from another.
 *
 * `sourceIdentity` is validated before it is written. A record carrying an unredacted
 * endpoint or a malformed genesis hash is refused at the point it would be created rather
 * than discovered by a verifier later: the capture tool is the only place that can decline
 * to persist it, and a file that exists is a file someone will eventually trust.
 */
export function buildRecord(input: RecordInput, artifact: unknown, hasher: Hasher): CaptureRecord {
  const problems = sourceIdentityProblems(input.sourceIdentity);
  if (problems.length > 0) {
    throw new Error(`refusing to build a record with a malformed sourceIdentity: ${problems.join("; ")}`);
  }

  return {
    schema: MANIFEST_SCHEMA,
    id: input.id,
    kind: input.kind,
    network: input.network,
    capturedAt: input.capturedAt,
    observedAt: input.observedAt,
    sourceIdentity: input.sourceIdentity,
    request: input.request,
    artifactPath: input.artifactPath,
    artifactDigest: digestWith(hasher, artifact),
    owner: input.owner,
    space: input.space,
    discriminator: input.discriminator,
    dataByteLength: input.dataByteLength,
    slot: input.slot,
  };
}

/**
 * The fields a repeated capture is allowed to differ on.
 *
 * Listed **by name** rather than detected by a heuristic. An exclusion list written
 * down is a claim a test can check; a rule like "drop anything that looks like a
 * date" would silently swallow a real difference the day a field is renamed.
 *
 * `artifactDigest` is volatile for an indirect reason: the artifact embeds
 * `observedAt`, so the digest covers the timestamp. Excluding it here is honest only
 * because `stableArtifactOf` strips the same field before the artifact is compared —
 * the two exclusions are one decision, and they are documented together.
 */
export const VOLATILE_RECORD_FIELDS: readonly string[] = [
  "capturedAt",
  "observedAt",
  "artifactDigest",
];

/** The artifact field that makes a re-capture legitimately different. */
export const VOLATILE_ARTIFACT_FIELDS: readonly string[] = ["observedAt"];

/**
 * The artifact with its volatile field removed, for a cross-capture comparison.
 *
 * A re-capture of an unchanged account must produce the same artifact apart from
 * `observedAt`. Comparing the raw artifacts would fail on the clock alone and hide
 * whether anything else moved; comparing these stripped forms fails only when the
 * account actually changed.
 */
export function stableArtifactOf(artifact: unknown): unknown {
  if (!isRecord(artifact)) return artifact;

  const stable: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(artifact)) {
    if (VOLATILE_ARTIFACT_FIELDS.includes(key)) continue;
    stable[key] = value;
  }

  return stable;
}

/** The record with its explicitly variable fields removed. */
export function stablePartOf(record: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const stable: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (VOLATILE_RECORD_FIELDS.includes(key)) continue;
    stable[key] = value;
  }

  return stable;
}

/** True when `value` looks like a capture record. Used by the verifier's loader. */
export function isCaptureRecord(value: unknown): value is CaptureRecord {
  return captureRecordShapeOf(value) === "v2";
}

/**
 * Which generation a file belongs to, without deciding that it is verifiable.
 *
 * ## Why this is separate from `isCaptureRecord`
 *
 * `data/capture/` still holds the ten gen-1 records. They are not corrupt: they are
 * complete records of a contract that had no `genesisHash`, so no v2 rule can read
 * them. A verifier that reported "record is not a capture record" for each one
 * collapsed *legacy* into *malformed*, and the same collapse made their artifacts
 * look orphaned — a reader was told both that the records were unreadable and that
 * nothing named the artifacts, which was false in two directions.
 *
 * The shape is a fact about the schema tag, not a claim that the bytes are sound. A
 * v2 file whose `artifactPath` is missing is malformed, not v2: the shape answers
 * "can the v2 verifier even begin", and a record it cannot name an artifact for is
 * one it cannot begin on.
 */
export function captureRecordShapeOf(value: unknown): CaptureRecordShape {
  if (!isRecord(value)) return "malformed";
  if (value.schema === MANIFEST_SCHEMA) {
    return typeof value.artifactPath === "string" ? "v2" : "malformed";
  }
  if (value.schema === LEGACY_MANIFEST_SCHEMA) return "legacy-v1";

  return "malformed";
}

/**
 * Whether replacing `stored` with `incoming` would drop a cluster proof.
 *
 * ## Why a write needs this question asked
 *
 * A `--force` recapture exists so a human can replace a record they believe is wrong.
 * It must not become a way to replace a record that *proves* its cluster with one that
 * merely *asserts* it. A measurement found the failure: a transient genesis-hash
 * failure during a forced recapture replaced ten good records with ten that verified
 * as `unknown`, and the run reported success.
 *
 * ## Why "proves" means membership in `trusted`, not "is a non-empty string"
 *
 * The first version of this predicate asked only whether the hash was a non-empty
 * string. Phase 10.4.1 measured the consequence: an endpoint answering `"1111…"` or
 * `"nonsense"` counted as a proof, so a forced recapture replaced a measured hash with
 * a meaningless one and reported success — the same defect the guard was written for,
 * reached by a different route. A string is not a measurement. Only a hash that this
 * repository has **measured** is a cluster proof, and `trusted` is where that set
 * comes from.
 *
 * ## Why `trusted` is a parameter and not a constant
 *
 * The known-hash table lives in `adapters/solana/rpc-target.ts`, and `core/` may not
 * import an adapter. Passing it in keeps the dependency pointing the right way and
 * keeps this module testable against a set a test controls. A caller that passes an
 * empty set gets "nothing proves anything", which is the honest reading of having no
 * anchor.
 *
 * ## Why only the cluster proof is guarded
 *
 * A recapture legitimately changes bytes, timestamps, digests and sizes: the account
 * may have changed, which is the whole reason to recapture. Losing the genesis hash is
 * not a legitimate change, because it is not a fact about the account — it is a fact
 * about the endpoint, and a retry normally recovers it.
 *
 * ## Why a *different* trusted hash also counts as a weakening
 *
 * A stored record whose hash names mainnet replaced by one whose hash names devnet is
 * not an upgrade: it is a cluster change, and the pool address means something else on
 * another network. The guard therefore compares the **specific** hash, not merely
 * whether the incoming side has some trusted hash. Phase 10.4.1 measured that this
 * direction was allowed under the old rule.
 */
export function wouldWeakenClusterProof(
  stored: unknown,
  incoming: unknown,
  trusted: Iterable<unknown>,
): boolean {
  const before = provenHashOf(stored, trusted);
  if (before === null) return false;

  // A proof replaced by a proof is not a weakening, but only when it is the *same*
  // proof: swapping one network's measured hash for another's changes what the record
  // is evidence of.
  return provenHashOf(incoming, trusted) !== before;
}

/**
 * The trusted genesis hash a record carries, or `null` when it proves nothing.
 *
 * Split out so the comparison above reads as one sentence. The `null` return is what
 * makes a record with no proof — or a malformed one, or one naming an unknown chain —
 * unable to be weakened: it never had anything to lose.
 */
function provenHashOf(record: unknown, trusted: Iterable<unknown>): string | null {
  if (!isRecord(record)) return null;
  if (!isRecord(record.sourceIdentity)) return null;
  const hash = record.sourceIdentity.genesisHash;

  return isTrustedGenesisHash(hash, trusted) ? hash : null;
}

/**
 * Whether the record's measured genesis hash names the cluster it declared.
 *
 * ## Why this is a separate function rather than a field comparison
 *
 * `cluster` is what the operator typed. `genesisHash` is what the node answered. A
 * check that compares `cluster` to the artifact's `network` field compares two copies
 * of the same input and can never fail — it is the shape of a check without being one.
 * This function asks the only question that can fail: **does the network the node says
 * it is equal the network the operator says it is?**
 *
 * ## The three states
 *
 * `pass` when both are present and agree. `fail` when both are present and disagree —
 * the declaration was wrong, so nothing built on it is trustworthy. `unknown` when the
 * genesis read failed, because "we could not measure it" is not "it agrees".
 *
 * ## Why a measured hash must also be *shaped* like one
 *
 * A value that is not a base58 hash at 43-44 characters cannot be a genesis hash, so a
 * record carrying one is a corrupt record, not a measurement. Reporting `unknown` for
 * it is the honest reading: nothing was measured, so there is nothing to agree with.
 * Reporting `pass` would let a declared cluster be treated as verified because its
 * accompanying hash was merely a non-empty string, which is exactly the weakness
 * Phase 10.4.1 measured. `fail` would be wrong too — a malformed value does not
 * contradict the declaration, it fails to address it.
 *
 * The expected hash is supplied by the caller rather than looked up here, so this
 * module stays free of the adapter that holds the known-hash table. That also means
 * this function cannot tell a trusted hash from a well-formed one: it answers "do these
 * two agree", and the caller must supply an expected hash it actually trusts.
 */
export function clusterAgreementOf(
  record: unknown,
  expectedGenesisHash: string | null,
): "pass" | "fail" | "unknown" {
  if (!isRecord(record)) return "unknown";
  const source = isRecord(record.sourceIdentity) ? record.sourceIdentity : null;
  const observed = source === null ? null : source.genesisHash;
  if (!isGenesisHashShaped(observed)) return "unknown";
  if (expectedGenesisHash === null) return "unknown";

  return observed === expectedGenesisHash ? "pass" : "fail";
}
