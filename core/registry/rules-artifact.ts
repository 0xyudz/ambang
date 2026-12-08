/**
 * R13–R19: the artifact bytes, and the account they describe.
 *
 * ## Why the digest is checked before the content
 *
 * The order is deliberate (Phase 3.12 §6.6): the digest proves the bytes are the
 * bytes the registry recorded, and only then is it worth asking what they say. A
 * rule that read `artifact.request.address` before R15 would be reading a value an
 * attacker controls and the registry never agreed to.
 *
 * ## Why R16 needs `request`
 *
 * A `getAccountInfo` response does not contain its own request. Without
 * `artifact.request.address`, pool A's artifact would satisfy pool B's entry
 * whenever the two shared a program and a layout — which is exactly the C1 attack.
 * The address in the request is what binds bytes to a pool.
 *
 * ## Why R18 exists at all
 *
 * Phase 3.12 §4.3: the artifact **may** carry its own `observedAt` for human
 * auditability, and if it does it must agree with the evidence record. It is
 * allowed to be absent — the record is the source of truth — but disagreement is a
 * corrupt record, and `timestamp-disagreement` is its own reason so it is never
 * reported as staleness.
 *
 * ## What the digest does not prove
 *
 * Consistency with a committed registry. Not authorship, and not that the bytes are
 * what the chain holds. A caller who can rewrite both the artifact and the registry
 * produces a self-consistent pair that passes every rule here (Phase 3.12 §4.7, H1
 * residual). Nothing in this file claims otherwise.
 */
import { readArtifact } from "./artifact-reader.js";
import { decodeBase64 } from "./account-bytes.js";
import { refusalOf } from "./rules.js";
import { chain, digestOrNull, isDigest, isRecord, passed, stopped } from "./guards.js";
import { checkLayoutExists, checkLayoutMatches } from "./rules-layout.js";
import type { Stage } from "./guards.js";
import type {
  AccountContext,
  ArtifactContext,
  LayoutContext,
  TimestampContext,
} from "../types/registry.js";

/** R13: the artifact is readable and parses to an object. */
export function checkArtifactReadable(context: TimestampContext): Stage<ArtifactContext> {
  const read = readArtifact(context.artifacts, context.evidence.artifactPath);
  if (!read.ok) return stopped(refusalOf("R13", read.why));

  return passed({ ...context, artifact: read.value });
}

/** R14/R15: the digest is well formed, and the bytes hash to it. */
export function checkArtifactDigest(context: ArtifactContext): Stage<ArtifactContext> {
  const declared = context.evidence.artifactDigest;
  if (!isDigest(declared)) return stopped(refusalOf("R14"));

  const observed = digestOrNull(context.hasher, context.artifact);
  if (observed === null) return stopped(refusalOf("R13", "not-canonicalisable"));
  if (observed !== declared) return stopped(refusalOf("R15"));

  return passed(context);
}

/**
 * R16/R17/R18/R19: the response names this pool, carries an account, and the
 * account is owned by the program the entry recorded.
 *
 * R17 decodes the base64 payload here, so R22 and R23 measure bytes that were
 * proven decodable. A string that is not valid base64 is
 * `artifact-response-malformed` rather than a length of zero: "there are no bytes"
 * and "these bytes are not base64" are different facts, and only one of them is a
 * measurement.
 */
export function checkArtifactResponse(context: ArtifactContext): Stage<AccountContext> {
  const request = context.artifact.request;
  if (!isRecord(request) || request.address !== context.entry.poolAddress) {
    return stopped(refusalOf("R16"));
  }

  const account = accountOf(context.artifact);
  if (account === null) return stopped(refusalOf("R17"));

  const stamped = context.artifact.observedAt;
  if (Object.hasOwn(context.artifact, "observedAt") && stamped !== context.evidence.observedAt) {
    return stopped(refusalOf("R18"));
  }
  if (account.owner !== context.observedProgramId) return stopped(refusalOf("R19"));

  return passed({ ...context, account });
}

type Account = { readonly owner: string; readonly bytes: readonly number[] };

/**
 * The account `{ owner, data }` from a `getAccountInfo` response, decoded.
 *
 * `null` for every malformed shape: no `response`, no `result.value`, an `owner`
 * that is not a string, a `data` that is not valid base64. Each of those is R17,
 * and the caller does not need to know which — it needs to know the response is
 * unusable.
 */
function accountOf(artifact: Readonly<Record<string, unknown>>): Account | null {
  const value = resultValueOf(artifact);
  if (value === null) return null;
  if (typeof value.owner !== "string" || typeof value.data !== "string") return null;

  const bytes = decodeBase64(value.data);
  if (bytes === null) return null;

  return { owner: value.owner, bytes };
}

function resultValueOf(artifact: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> | null {
  const response = artifact.response;
  if (!isRecord(response)) return null;
  const result = response.result;
  if (!isRecord(result)) return null;

  return isRecord(result.value) ? result.value : null;
}

/**
 * Phase 3 — R13 through R23.
 *
 * The bytes, then what they describe. R13–R15 prove the artifact is the artifact
 * the registry recorded; R16–R19 bind it to this pool and this program; R20–R23
 * measure the account against the layout's shape.
 */
export function checkBytes(context: TimestampContext): Stage<LayoutContext> {
  return chain(checkArtifactReadable(context), (read) =>
    chain(checkArtifactDigest(read), (digest) =>
      chain(checkArtifactResponse(digest), (account) =>
        chain(checkLayoutExists(account), (layout) => checkLayoutMatches(layout)),
      ),
    ),
  );
}
