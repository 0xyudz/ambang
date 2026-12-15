/**
 * The two gates every capture passes before it can be promoted: shape, then provenance.
 *
 * ## Why this is separate from `promotion-observation.ts`
 *
 * A promotion asks two questions in order, and only the first is cheap. *Is this a record at
 * all?* is answered from the record's own keys; *are these bytes the bytes it names, taken
 * from the cluster it claims?* needs the artifact store, the hasher and the trusted genesis
 * hashes. Keeping the first question in its own module means the expensive one is only ever
 * reached by something that already has a plausible shape, and it means the shape checks can
 * be read — and mutated — without an artifact store in hand.
 *
 * ## Why the genesis hash must be *trusted*, not merely well formed
 *
 * Phase 10.4.1 measured that accepting any non-empty string let an endpoint answering
 * `"nonsense"` count as a cluster proof. A record is promotable only when its measured
 * genesis hash is the hash this build has measured **for the cluster the record declares**.
 * `clusterAgreementOf` is that comparison, and it is the only one here whose two sides come
 * from different sources: `sourceIdentity.cluster` is what the operator typed,
 * `sourceIdentity.genesisHash` is what the node answered.
 *
 * A declared cluster this build has never measured maps to `null`, which
 * `clusterAgreementOf` reports as `unknown`. That is a refusal rather than a pass: "we have
 * no anchor for this network" is not "the network agrees", and a promotion that read it as
 * agreement would be the exact fail-open the phase closed.
 *
 * ## Why the problems are collected rather than the first one returned
 *
 * An operator fixing a capture needs the whole list. A report that shows one problem per run
 * turns a five-minute repair into five runs, and it also hides whether two problems share a
 * cause.
 */
import type { Hasher } from "../hash/digest.js";
import { isStrictInstant } from "../time/strict-instant.js";
import { EVIDENCE_KINDS } from "../types/mechanism.js";
import { readArtifact } from "./artifact-reader.js";
import { clusterAgreementOf, MANIFEST_SCHEMA } from "./capture-record.js";
import { digestOrNull, isDigest, isNonEmptyString, isRecord } from "./guards.js";
import { canonicalSourceIdentityOf, sourceIdentityProblems } from "./source-identity.js";
import type { CanonicalSourceIdentity } from "./source-identity.js";

/** Everything the provenance checks read, injected so this module stays pure. */
export type PromotionContext = {
  /** Artifact path -> file text, or a marker for an unreadable entry. */
  readonly artifacts: Readonly<Record<string, unknown>>;
  /** The parsed `config/registry-expectations.json`. */
  readonly expectations: unknown;
  readonly hasher: Hasher;
  /** The PDA deriver R42 needs; `unknown` because a caller may not have wired one. */
  readonly deriveProgramAddress: unknown;
  /**
   * Cluster name -> the genesis hash this build has measured for it.
   *
   * A map rather than a list, because the question is "does the measured hash equal the hash
   * of the cluster this record declares", and a list of hashes cannot answer which cluster a
   * hash belongs to.
   */
  readonly genesisHashes: Readonly<Record<string, string>>;
};

/** The record is the v2 manifest and carries every field the later checks need. */
export function shapeProblems(record: Readonly<Record<string, unknown>>): readonly string[] {
  return [...identityProblems(record), ...requestProblems(record)];
}

/** The record's own identifying fields, and the schema marker that makes them mean anything. */
function identityProblems(record: Readonly<Record<string, unknown>>): readonly string[] {
  const problems: string[] = [];

  if (record.schema !== MANIFEST_SCHEMA) problems.push(`schema is not ${MANIFEST_SCHEMA}`);
  if (!isNonEmptyString(record.id)) problems.push("id is not a non-empty string");
  if (!isEvidenceKind(record.kind)) problems.push(`kind ${String(record.kind)} is not an evidence kind`);
  if (!isNonEmptyString(record.network)) problems.push("network is not a non-empty string");
  if (!isStrictInstant(record.observedAt)) problems.push("observedAt is not a strict instant");

  return problems;
}

/** The request the capture recorded, and the artifact reference that must resolve. */
function requestProblems(record: Readonly<Record<string, unknown>>): readonly string[] {
  const request = isRecord(record.request) ? record.request : null;
  const problems: string[] = [];

  if (request === null || !isNonEmptyString(request.address)) {
    problems.push("request.address is not a non-empty string");
  }
  if (!isNonEmptyString(record.artifactPath)) problems.push("artifactPath is not a non-empty string");
  if (!isDigest(record.artifactDigest)) problems.push("artifactDigest is not a sha256 digest");

  return problems;
}

/**
 * The cluster proof, the artifact digest, and the artifact's own timestamp.
 *
 * `clusterAgreementOf` returns `unknown` when the genesis read failed and `fail` when it
 * names another network. Both block: "we could not measure it" is not "it agrees", and a
 * record whose measured chain contradicts its declaration has a wrong declaration, so
 * everything built on it would inherit the error.
 */
export function provenanceProblems(
  record: Readonly<Record<string, unknown>>,
  context: PromotionContext,
): readonly string[] {
  const problems = [
    ...clusterProblems(record, context),
    ...sourceIdentityProblems(record.sourceIdentity),
  ];
  const read = readArtifact(context.artifacts, record.artifactPath);
  if (!read.ok) return [...problems, `artifact unreadable (${read.why})`];

  if (digestOrNull(context.hasher, read.value) !== record.artifactDigest) {
    problems.push("artifact digest does not match the record");
  }
  if (Object.hasOwn(read.value, "observedAt") && read.value.observedAt !== record.observedAt) {
    problems.push("artifact observedAt disagrees with the record");
  }

  return [
    ...problems,
    ...sourceIdentityDisagreements(record, read.value),
    ...slotDisagreements(record, read.value),
  ];
}

/**
 * Whether the record's slot is the slot the artifact carries, or the reason it is not.
 *
 * ## Why a slot mismatch is refused rather than tolerated
 *
 * The slot is the only field that says *which* state of a mutable account was captured. Two
 * captures of one pool have the same owner, size and discriminator and differ only here, so a
 * record that names one slot while its artifact carries another is describing a different
 * observation. That is the same class of contradiction as a digest mismatch and is refused the
 * same way.
 *
 * ## Why an absent slot on either side is not a contradiction
 *
 * Gen-2 records and artifacts predate this field, and a node may omit `context.slot`. "Neither
 * side says" and "the two sides say different things" are different findings; only the second
 * is a contradiction. Both `null` values compare equal, which is the honest reading of two
 * absences.
 */
function slotDisagreements(
  record: Readonly<Record<string, unknown>>,
  artifact: Readonly<Record<string, unknown>>,
): readonly string[] {
  const fromArtifact = slotOfArtifact(artifact);
  if (fromArtifact === null) return [];

  return record.slot === fromArtifact ? [] : ["artifact slot disagrees with the record"];
}

/** `response.result.context.slot` when it is an integer, else `null`. */
function slotOfArtifact(artifact: Readonly<Record<string, unknown>>): number | null {
  const response = isRecord(artifact.response) ? artifact.response : null;
  const result = response !== null && isRecord(response.result) ? response.result : null;
  const context = result !== null && isRecord(result.context) ? result.context : null;
  if (context === null) return null;

  return Number.isInteger(context.slot) ? (context.slot as number) : null;
}

/**
 * Every reason the record's source identity and the artifact's are not the same claim.
 *
 * ## Why this comparison exists when the digest already covers the artifact
 *
 * The digest proves the artifact is the artifact the record names. It says nothing about the
 * record's *own* `sourceIdentity`, which is a separate copy of the same four fields. Without
 * this check a record could declare `endpointHost: https://approved.example` while its
 * artifact carried another host, and promotion would happily copy the artifact into
 * `data/evidence/` — where R47 would then read the artifact's value and pass, while the
 * human-audited record said something else.
 *
 * ## Why an artifact with no identity is not a disagreement
 *
 * Gen-2 records were captured before `buildArtifact` wrote the field. Their artifacts are
 * honest and predate the contract, so "the artifact does not say" is reported as its own
 * refusal — `artifact carries no sourceIdentity` — rather than as a mismatch. That keeps the
 * finding accurate: nothing disagreed; a field is missing. Either way the record does not
 * promote, which is the fail-closed direction.
 */
function sourceIdentityDisagreements(
  record: Readonly<Record<string, unknown>>,
  artifact: Readonly<Record<string, unknown>>,
): readonly string[] {
  if (!Object.hasOwn(artifact, "sourceIdentity")) {
    return ["artifact carries no sourceIdentity, so the record's claim is uncorroborated"];
  }

  const fromRecord = canonicalSourceIdentityOf(record.sourceIdentity);
  const fromArtifact = canonicalSourceIdentityOf(artifact.sourceIdentity);
  if (fromRecord === null) return ["record sourceIdentity is not canonical"];
  if (fromArtifact === null) return ["artifact sourceIdentity is not canonical"];

  return SAME_SOURCE(fromRecord, fromArtifact) ? [] : ["artifact sourceIdentity disagrees with the record"];
}

/** The four fields compared as one value, so a new field cannot be forgotten here. */
function SAME_SOURCE(
  left: CanonicalSourceIdentity,
  right: CanonicalSourceIdentity,
): boolean {
  return (
    left.cluster === right.cluster &&
    left.genesisHash === right.genesisHash &&
    left.endpointHost === right.endpointHost &&
    left.authentication === right.authentication
  );
}

/**
 * Whether the measured genesis hash proves the cluster the record declares.
 *
 * The expected hash is looked up from the **declared** cluster, never from the measured hash
 * — the reverse lookup would let a record name its own cluster by presenting a hash.
 */
function clusterProblems(
  record: Readonly<Record<string, unknown>>,
  context: PromotionContext,
): readonly string[] {
  const source = isRecord(record.sourceIdentity) ? record.sourceIdentity : null;
  const declared = source === null ? null : source.cluster;
  const expected = isNonEmptyString(declared) ? (context.genesisHashes[declared] ?? null) : null;

  if (clusterAgreementOf(record, expected) === "pass") return [];

  return [`cluster proof does not prove ${String(declared)}: the measured genesis hash is not this network's`];
}

function isEvidenceKind(value: unknown): boolean {
  return typeof value === "string" && (EVIDENCE_KINDS as readonly string[]).includes(value);
}
