/**
 * Where a capture came from: one canonical shape, and the line between two different claims.
 *
 * ## The two claims this module refuses to merge
 *
 * A capture record has always carried a redacted endpoint host, and it is tempting to read
 * that as "this evidence came from provider X". It does not. An endpoint string is written
 * by the capture tool from a value the operator configured; anyone who can write the file
 * can write any host into it. So:
 *
 *   endpoint identity   the host the capture *says* it talked to. A declaration. Never proof.
 *   provider authenticity   who actually served the bytes. No offline artefact can carry it.
 *
 * What *can* be measured is neither of those: it is **cluster identity**, via the genesis
 * hash the node itself answered. That is why `providerProofOf` exists and why it is the only
 * function here that returns "verified". An approved-host list (R47) is an *endpoint* policy —
 * it narrows which declaration is acceptable, and it cannot promote a declaration into a
 * proof. The classifier's refusal detail says so in words, so a reader is never told that
 * matching a host string established provenance.
 *
 * ## Why the canonical shape is defined here rather than in `capture-record.ts`
 *
 * Three places need it and must not disagree: the capture tool (writes it), promotion
 * (refuses a record whose artifact and record disagree), and the classifier (R47 reads it
 * out of a digest-verified artifact). A shape defined in the writer and re-checked loosely
 * by the reader is how a field comes to mean two things. One definition, one validator.
 *
 * ## Why `endpointHost` is validated as *already redacted*
 *
 * `redactEndpoint` in the adapter is the only function permitted to turn a secret-bearing
 * URL into text. If this validator accepted any string, a caller could store
 * `https://host/?api-key=…` and the "redacted" field would become the leak. So the accepted
 * form is the redacted form and nothing else: a scheme, a host, optional `<segment>`
 * placeholders and an optional `?<redacted>`. A raw URL with a real query fails here.
 *
 * ## What this module does not do
 *
 * It does not decide whether the declared cluster is the *right* cluster for a pool, and it
 * does not decide whether the genesis hash is trusted — `core/` may not import the adapter
 * that holds the trusted table, so both are caller inputs. See `genesis-proof.ts` for why
 * the trusted set is passed in rather than duplicated.
 */
import { isGenesisHashShaped } from "./genesis-proof.js";
import { isRecord } from "./guards.js";

/** Whether the capture sent a credential. Says nothing about which provider was reached. */
export type AuthenticationClass = "public" | "authenticated";

/**
 * The canonical source identity, as it is written into a capture record and an artifact.
 *
 * Field order is fixed by `canonicalize`, so two identities with the same values serialize
 * identically and therefore hash identically. That is what lets an artifact's digest cover
 * the source identity (see `buildArtifact`).
 */
export type CanonicalSourceIdentity = {
  /** The cluster the operator declared: `mainnet-beta`, `devnet` or `testnet`. */
  readonly cluster: string;
  /** The genesis hash the node answered, or `null` when that read failed. */
  readonly genesisHash: string | null;
  /** The **redacted** endpoint host. A declaration, not a proof. */
  readonly endpointHost: string;
  readonly authentication: AuthenticationClass;
};

/**
 * The redacted endpoint form, and the only form accepted.
 *
 * `https://api.mainnet-beta.solana.com`, `https://host/<segment>?<redacted>`, and an
 * optional port. A raw path segment or a raw query string is refused, which is what keeps a
 * provider key out of a field the whole repository treats as safe to print.
 */
const REDACTED_ENDPOINT = /^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/<segment>)*(?:\?<redacted>)?$/;

/** A base58 cluster name as this repository spells it. Deliberately permissive on the set. */
const CLUSTER_NAME = /^[a-z][a-z0-9-]{2,31}$/;

/** The two authentication classes a capture can record. */
const AUTHENTICATION_CLASSES: readonly string[] = ["public", "authenticated"];

/**
 * Every reason `value` is not a canonical source identity, or `[]` when it is one.
 *
 * Absent and malformed are different findings and are reported differently by callers: an
 * artifact with no `sourceIdentity` at all is legacy evidence (predates the contract), while
 * one whose `sourceIdentity.genesisHash` is a number is corrupt. This function reports the
 * reasons; the caller decides which sentence to print.
 */
export function sourceIdentityProblems(value: unknown): readonly string[] {
  if (!isRecord(value)) return ["sourceIdentity is not an object"];

  return [...clusterProblem(value), ...genesisProblem(value), ...endpointProblem(value), ...authProblem(value)];
}

/** The cluster name, which is the operator's declaration and never a measurement. */
function clusterProblem(value: Readonly<Record<string, unknown>>): readonly string[] {
  return typeof value.cluster === "string" && CLUSTER_NAME.test(value.cluster)
    ? []
    : ["sourceIdentity.cluster is not a cluster name"];
}

/**
 * The measured genesis hash: `null` (a failed read) or base58-shaped.
 *
 * `null` is accepted here because it is a *measured absence*; whether it proves anything is
 * `providerProofOf`'s question, and it answers `false`. Rejecting it here would make a capture
 * whose genesis read failed unpromotable rather than merely unproven, which is a different
 * decision and not this function's to make.
 */
function genesisProblem(value: Readonly<Record<string, unknown>>): readonly string[] {
  return value.genesisHash === null || isGenesisHashShaped(value.genesisHash)
    ? []
    : ["sourceIdentity.genesisHash is neither null nor a base58 genesis hash"];
}

/** The endpoint, which must already be redacted. See the module header. */
function endpointProblem(value: Readonly<Record<string, unknown>>): readonly string[] {
  return typeof value.endpointHost === "string" && REDACTED_ENDPOINT.test(value.endpointHost)
    ? []
    : ["sourceIdentity.endpointHost is not a redacted endpoint"];
}

function authProblem(value: Readonly<Record<string, unknown>>): readonly string[] {
  return typeof value.authentication === "string" && AUTHENTICATION_CLASSES.includes(value.authentication)
    ? []
    : ["sourceIdentity.authentication is not public or authenticated"];
}

/**
 * The value as a canonical identity, or `null` for anything this module would refuse.
 *
 * Returning `null` rather than a partially-filled object is deliberate: a caller that needs
 * the identity either has a complete one or has nothing, and there is no half-state in which
 * R47 could match a host against a `cluster` it never validated.
 */
export function canonicalSourceIdentityOf(value: unknown): CanonicalSourceIdentity | null {
  if (sourceIdentityProblems(value).length > 0) return null;

  const record = value as Readonly<Record<string, unknown>>;

  return {
    cluster: record.cluster as string,
    genesisHash: record.genesisHash as string | null,
    endpointHost: record.endpointHost as string,
    authentication: record.authentication as AuthenticationClass,
  };
}

/**
 * The endpoint the capture *declares*, or `null`. This is endpoint identity and nothing more.
 *
 * Named for what it is. A caller that wants to know whether the provider is trustworthy
 * cannot get that answer here, and the name is the reminder.
 */
export function declaredEndpointOf(identity: CanonicalSourceIdentity): string {
  return identity.endpointHost;
}

/**
 * Whether the genesis hash proves the cluster the identity declares.
 *
 * The only function in this module that can return `true`, because it is the only claim a
 * capture makes that the node itself answered rather than the operator typing it. `trusted`
 * is the caller's known-hash map: cluster name -> measured hash. An unknown cluster, a
 * missing measurement, and a hash naming another network are all `false` — "we have no anchor
 * for this" is not "the network agrees".
 */
export function providerProofOf(
  identity: CanonicalSourceIdentity,
  trusted: Readonly<Record<string, string>>,
): boolean {
  const expected = trusted[identity.cluster];
  if (expected === undefined) return false;

  return identity.genesisHash === expected;
}
