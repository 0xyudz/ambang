/**
 * Turning one committed capture into an observation a registry may be built from.
 *
 * ## Why promotion is a function and not a transcription
 *
 * `data/capture-gen2/` is a capture store, not a registry: no loader reads it at run time,
 * and a record there proves only that the capture tool wrote it. A registry entry claims
 * more — that the bytes at `artifactPath` are the bytes the record names, that the account
 * is owned by the program the entry records, and that the layout the entry points at is the
 * layout the account actually has. Those claims are checkable, so this module checks them
 * before an entry can exist.
 *
 * Hand-writing `registry.json` by reading the captures would make the registry a
 * transcription of the thing it is meant to be checked against, and a transcription error
 * would be indistinguishable from a lie.
 *
 * ## Why the expectations file is the authority, not the record
 *
 * `config/registry-expectations.json` was declared independently of every capture — its own
 * `_comment` says so. Owner, space, discriminator and the programdata digest are therefore
 * compared **to it**. A record that agrees with the artifact it names but not with the
 * expectations is a record of the wrong account, and it is refused here rather than
 * promoted.
 *
 * ## Why the program path does not measure the payload
 *
 * R35 hashes the programdata base64 **text**, because the payload is 1.7–13.3 MB and the
 * repository's base64 decoder recurses far enough to overflow the stack on input that size.
 * `measurePayload` refuses anything above three million characters outright, so a promotion
 * that called `dataByteLengthOf` on programdata would refuse every real program for being
 * unmeasurable. This module hashes the text and never decodes it, which is the same choice
 * `rules-program.ts` makes and for the same reason.
 *
 * ## What a promotion does not establish
 *
 * That the chain still holds these bytes. Every check here compares two committed files, and
 * a caller who can rewrite both passes all of them (H1). The claim is consistency with an
 * independent declaration — the strongest claim a committed registry can make.
 */
import { readArtifact } from "./artifact-reader.js";
import { dataByteLengthOf, discriminatorOf } from "./evidence-artifact.js";
import { digestOrNull, isRecord } from "./guards.js";
import { deriveProgramDataAddress, ownerOf, requestAddressOf } from "./program-identity.js";
import { accountExpectationOf, programExpectationOf } from "./promotion-expectations.js";
import type { AccountExpectation, ProgramExpectation } from "./promotion-expectations.js";
import { provenanceProblems, shapeProblems } from "./promotion-record.js";
import type { PromotionContext } from "./promotion-record.js";

/** A pool account observation that satisfied every promotion check. */
export type VerifiedPool = {
  readonly kind: "pool-selector";
  readonly evidenceId: string;
  readonly observedAt: string;
  readonly artifactPath: string;
  readonly artifactDigest: string;
  readonly poolAddress: string;
  /** The account's owner program, taken from the independent expectation. */
  readonly programId: string;
  readonly space: number;
  readonly discriminator: string;
};

/** A program-deployment observation that satisfied every promotion check. */
export type VerifiedProgram = {
  readonly kind: "program-deployment";
  readonly evidenceId: string;
  readonly observedAt: string;
  readonly artifactPath: string;
  readonly artifactDigest: string;
  readonly programId: string;
  readonly loaderProgramId: string;
  readonly programDataHash: string;
};

export type VerifiedObservation = VerifiedPool | VerifiedProgram;

export type PromotionRead =
  | { readonly ok: true; readonly observation: VerifiedObservation }
  | { readonly ok: false; readonly problems: readonly string[] };

/** A parsed artifact, or the reason it could not be read. */
type ArtifactRead =
  | { readonly ok: true; readonly value: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly why: string };

/**
 * Reads one record into a verified observation, or names every reason it is not one.
 *
 * The kind is checked by `shapeProblems` before the branch, so the `else` here is
 * `program-deployment` and not "anything that is not a pool".
 */
export function readPromotion(record: unknown, context: PromotionContext): PromotionRead {
  if (!isRecord(record)) return failed(["record is not an object"]);

  const problems = [...shapeProblems(record), ...provenanceProblems(record, context)];
  if (problems.length > 0) return failed(problems);

  return record.kind === "pool-selector"
    ? poolObservation(record, context)
    : programObservation(record, context);
}

/** R19/R22/R23 as promotion checks: the account is this program's, at this shape. */
function poolObservation(
  record: Readonly<Record<string, unknown>>,
  context: PromotionContext,
): PromotionRead {
  const address = requestAddressOf(record);
  const declared = accountExpectationOf(context.expectations, address);
  if (declared === null) return failed(["no independent account expectation names this pool"]);

  const artifact = artifactOf(record, context);
  if (!artifact.ok) return failed([artifact.why]);

  const problems = poolProblems(artifact.value, declared);
  if (problems.length > 0) return failed(problems);

  return passed({
    kind: "pool-selector",
    evidenceId: record.id as string,
    observedAt: record.observedAt as string,
    artifactPath: record.artifactPath as string,
    artifactDigest: record.artifactDigest as string,
    poolAddress: address as string,
    programId: declared.owner,
    space: declared.space,
    discriminator: declared.discriminator,
  });
}

/**
 * The three facts a pool account must have, each compared to the independent declaration.
 *
 * A `null` from `dataByteLengthOf` or `discriminatorOf` is an unmeasurable payload, and it
 * cannot equal the declared number or hex string, so it refuses rather than passing.
 */
function poolProblems(
  artifact: Readonly<Record<string, unknown>>,
  declared: AccountExpectation,
): readonly string[] {
  const data = payloadOf(artifact);
  if (data === null) return ["artifact has no base64 payload"];

  const problems: string[] = [];
  if (ownerOf(artifact) !== declared.owner) problems.push("account owner is not the expected program");
  if (dataByteLengthOf(data) !== declared.space) problems.push("decoded payload length is not the expected space");
  if (discriminatorOf(data) !== declared.discriminator) problems.push("payload discriminator is not the expected one");

  return problems;
}

/** R35/R42/R43 as promotion checks: these bytes are this program's deployment. */
function programObservation(
  record: Readonly<Record<string, unknown>>,
  context: PromotionContext,
): PromotionRead {
  const address = requestAddressOf(record);
  const declared = programExpectationOf(context.expectations, address);
  if (declared === null) return failed(["no independent program expectation names this address"]);

  const artifact = artifactOf(record, context);
  if (!artifact.ok) return failed([artifact.why]);

  const problems = programProblems(artifact.value, declared, context);
  if (problems.length > 0) return failed(problems);

  return passed({
    kind: "program-deployment",
    evidenceId: record.id as string,
    observedAt: record.observedAt as string,
    artifactPath: record.artifactPath as string,
    artifactDigest: record.artifactDigest as string,
    programId: declared.programId,
    loaderProgramId: declared.loaderProgramId,
    programDataHash: declared.programDataHash,
  });
}

/**
 * The deployment must be *this* program's, and its bytes must be the declared ones.
 *
 * The derived address is compared first, and the digest second, because a digest comparison
 * against bytes that might belong to another program is a comparison against an attacker's
 * choice. R42's ordering rationale is the same one.
 */
function programProblems(
  artifact: Readonly<Record<string, unknown>>,
  declared: ProgramExpectation,
  context: PromotionContext,
): readonly string[] {
  const derived = deriveProgramDataAddress(
    context.deriveProgramAddress,
    declared.programId,
    declared.loaderProgramId,
  );
  if (derived === null) return ["programdata address could not be derived"];
  if (requestAddressOf(artifact) !== derived) return ["artifact address is not the derived programdata account"];

  const data = payloadOf(artifact);
  if (data === null) return ["artifact has no programdata payload"];

  const problems: string[] = [];
  if (ownerOf(artifact) !== declared.loaderProgramId) problems.push("programdata owner is not the declared loader");
  if (digestOrNull(context.hasher, data) !== declared.programDataHash) {
    problems.push("programdata digest does not match the independent expectation");
  }

  return problems;
}

/** The parsed artifact, or the reason it could not be read. */
function artifactOf(
  record: Readonly<Record<string, unknown>>,
  context: PromotionContext,
): ArtifactRead {
  const read = readArtifact(context.artifacts, record.artifactPath);

  return read.ok ? { ok: true, value: read.value } : { ok: false, why: `artifact unreadable (${read.why})` };
}

/** `response.result.value.data`, or `null` when the artifact is not a getAccountInfo reply. */
function payloadOf(artifact: Readonly<Record<string, unknown>>): string | null {
  const response = isRecord(artifact.response) ? artifact.response : null;
  const result = response !== null && isRecord(response.result) ? response.result : null;
  const value = result !== null && isRecord(result.value) ? result.value : null;

  return value !== null && typeof value.data === "string" ? value.data : null;
}

function passed(observation: VerifiedObservation): PromotionRead {
  return { ok: true, observation };
}

function failed(problems: readonly string[]): PromotionRead {
  return { ok: false, problems };
}
