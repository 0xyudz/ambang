/**
 * The eight checks, one function each, and nothing that decides the verdict.
 *
 * ## Why each check is its own function
 *
 * The requirement is that six different questions stay distinguishable, and the
 * cheapest way to lose that is a single function that computes several of them and
 * returns one boolean. So each check answers one question, names itself, and is
 * composed by the caller. A report that says `discriminator: pass` while
 * `program-ownership: fail` is telling the truth; a report that said `verified: false`
 * and stopped there would not be.
 *
 * ## Why `unknown` and `not-applicable` are separate
 *
 * `unknown` means a question was asked and could not be answered, and it blocks. A
 * caller who supplied no expected owner has not checked ownership, and reporting
 * `pass` would be claiming a check nobody performed. `not-applicable` means this
 * evidence kind has no such question — a programdata account has no layout `space` —
 * and it does not block, because blocking would refuse every valid deployment capture
 * for lacking a field the contract never reads.
 */
import { hexPrefix } from "./account-bytes.js";
import { MAX_MEASURABLE_CHARACTERS, measurePayload } from "./evidence-artifact.js";
import { digestWith } from "../hash/digest.js";
import type { Hasher } from "../hash/digest.js";
import {
  DISCRIMINATOR_BYTES,
  asRecord,
  check,
  decodedOf,
  requestOf,
  valueString,
} from "./verify-vocabulary.js";
import type { Check, Expectations } from "./verify-vocabulary.js";

/**
 * Byte integrity: the recorded digest equals the digest of these bytes.
 *
 * `unknown` when no record names a digest, because "no digest was recorded" and "the
 * digest is wrong" are different findings and only one of them is tampering.
 *
 * This check proves consistency and nothing else. A caller who can write the artifact
 * can compute a matching digest, so a pass here is not evidence of authenticity — the
 * H1 residual, stated in every report's `notEstablished`.
 */
export function digestCheck(artifact: unknown, expectations: Expectations, hasher: Hasher): Check {
  if (expectations.expectedDigest === null) {
    return check("byte-integrity", "unknown", "no expected digest was supplied");
  }

  const observed = digestOrNull(artifact, hasher);
  if (observed === null) return check("byte-integrity", "fail", "artifact is not hashable");
  if (observed !== expectations.expectedDigest) {
    return check("byte-integrity", "fail", "digest does not match the recorded value");
  }

  return check("byte-integrity", "pass", "digest matches the recorded value");
}

/** A canonical digest of the artifact, or `null` when it cannot be hashed. */
function digestOrNull(artifact: unknown, hasher: Hasher): string | null {
  try {
    return digestWith(hasher, artifact);
  } catch {
    return null;
  }
}

/**
 * Source provenance: the artifact carries the metadata a reader needs to audit it.
 *
 * This asks only whether the fields exist and are well formed. It cannot check that
 * they are *true*, and it does not try: a fabricated `network` would pass this check,
 * and that is stated in `notEstablished` rather than papered over.
 */
export function provenanceCheck(artifact: unknown): Check {
  const record = asRecord(artifact);
  if (record === null) return check("source-provenance", "fail", "artifact is not an object");

  const problems = provenanceProblems(record);

  return problems.length === 0
    ? check("source-provenance", "pass", "schema, id, kind, network and observedAt are present")
    : check("source-provenance", "fail", problems.join("; "));
}

/** The required provenance fields that are absent or not non-empty strings. */
function provenanceProblems(record: Readonly<Record<string, unknown>>): readonly string[] {
  const required = ["schema", "id", "kind", "network", "observedAt"] as const;
  const missing = required.filter((key) => typeof record[key] !== "string" || record[key] === "");

  return missing.map((key) => `${key} is missing or not a non-empty string`);
}

/** Account identity: the artifact was recorded against the address we meant. */
export function identityCheck(artifact: unknown, expectations: Expectations): Check {
  const request = requestOf(artifact);
  if (request === null) return check("account-identity", "fail", "artifact has no request object");
  if (request.address !== expectations.address) {
    return check("account-identity", "fail", "request.address is not the expected address");
  }

  return check("account-identity", "pass", "request.address is the expected address");
}

/**
 * Cluster: the artifact's declared network is the declared capture target.
 *
 * Read from `network` on the artifact, which is what the capture wrote from the
 * operator's stated cluster. It is not derived from a URL, and it is not proof the
 * node was on that cluster — only a measured genesis hash could be, and the capture
 * summary records that separately.
 */
export function clusterCheck(artifact: unknown, expectations: Expectations): Check {
  const record = asRecord(artifact);
  if (record === null) return check("cluster-match", "fail", "artifact is not an object");
  if (record.network !== expectations.cluster) {
    return check("cluster-match", "fail", "artifact network is not the declared capture cluster");
  }

  return check("cluster-match", "pass", "artifact network is the declared capture cluster");
}

/**
 * Program ownership: the account's owner is the expected program.
 *
 * Separate from `discriminatorCheck` on purpose. Eight matching discriminator bytes do
 * not establish who owns an account, and this check is the only one that asks.
 */
export function ownerCheck(artifact: unknown, expectations: Expectations): Check {
  if (expectations.expectedOwner === null) {
    return check("program-ownership", "unknown", "no expected owner was supplied");
  }

  const owner = valueString(artifact, "owner");
  if (owner === null) return check("program-ownership", "fail", "account has no owner string");
  if (owner !== expectations.expectedOwner) {
    return check("program-ownership", "fail", "account owner is not the expected program");
  }

  return check("program-ownership", "pass", "account owner is the expected program");
}

/**
 * Data decode: `response.result.value.data` is valid base64, when that is asked.
 *
 * An oversized payload is `not-applicable` for a `program-deployment`, because R35
 * hashes programdata's base64 text without decoding it — the question does not arise.
 * For a pool account the same payload is `unknown`, because there the length really is
 * asked for and this repository's decoder really cannot measure it.
 */
export function decodeCheck(artifact: unknown, expectations: Expectations): Check {
  const data = valueString(artifact, "data");
  if (data === null) return check("data-decode", "fail", "account has no data string");

  const measurement = measurePayload(data);
  if (measurement.kind === "undecodable") {
    return check("data-decode", "fail", "account data is not valid base64");
  }
  if (measurement.kind === "measured") {
    return check("data-decode", "pass", `account data decodes to ${measurement.byteLength} bytes`);
  }

  return oversizedCheck(measurement.characters, expectations);
}

/** The two readings of a payload above the decoder's ceiling. */
function oversizedCheck(characters: number, expectations: Expectations): Check {
  if (expectations.kind === "program-deployment") {
    return check(
      "data-decode",
      "not-applicable",
      `${characters} base64 characters; R35 hashes this text without decoding`,
    );
  }

  return check(
    "data-decode",
    "unknown",
    `${characters} base64 characters exceeds the ${MAX_MEASURABLE_CHARACTERS}-character decode ceiling`,
  );
}

/**
 * Account size: the decoded length is the expected structure size.
 *
 * Skipped by `kind` rather than by a null expectation, so a caller cannot accidentally
 * make it pass by forgetting to supply a number.
 */
export function sizeCheck(artifact: unknown, expectations: Expectations): Check {
  if (expectations.kind === "program-deployment") {
    return check("account-size", "not-applicable", "a program-deployment has no layout space");
  }
  if (expectations.expectedSpace === null) {
    return check("account-size", "unknown", "no expected size was supplied");
  }

  const bytes = decodedOf(artifact);
  if (bytes === null) return check("account-size", "fail", "account data is not decodable");
  if (bytes.length !== expectations.expectedSpace) {
    return check(
      "account-size",
      "fail",
      `decoded length ${bytes.length} is not ${expectations.expectedSpace}`,
    );
  }

  return check("account-size", "pass", `decoded length is ${expectations.expectedSpace}`);
}

/**
 * Discriminator: the first eight bytes are the expected account type.
 *
 * This is a fact about bytes and nothing else. It says the account's shape is the
 * shape we expected; it says nothing about which program owns it.
 */
export function discriminatorCheck(artifact: unknown, expectations: Expectations): Check {
  if (expectations.kind === "program-deployment") {
    return check("discriminator", "not-applicable", "a program-deployment has no discriminator");
  }
  if (expectations.expectedDiscriminator === null) {
    return check("discriminator", "unknown", "no expected discriminator was supplied");
  }

  const bytes = decodedOf(artifact);
  if (bytes === null) return check("discriminator", "fail", "account data is not decodable");

  const observed = hexPrefix(bytes, DISCRIMINATOR_BYTES);
  if (observed === null) {
    return check("discriminator", "fail", `account is shorter than ${DISCRIMINATOR_BYTES} bytes`);
  }
  if (observed !== expectations.expectedDiscriminator) {
    return check("discriminator", "fail", "first eight bytes are not the expected discriminator");
  }

  return check("discriminator", "pass", "first eight bytes are the expected discriminator");
}
