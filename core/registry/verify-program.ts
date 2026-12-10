/**
 * The check that asks whether a `program-deployment` artifact is the programdata account
 * of the program the **configuration** says it should be.
 *
 * ## The defect this closes, restated
 *
 * `verify-evidence.mjs` compared the artifact to expectations built from the record it was
 * checking: the address came from `record.request.address` and the digest from
 * `record.artifactDigest`. Both were written by the capture tool from the artifact itself,
 * so the comparison could only ever fail if the file had been edited after capture. It
 * could not fail for the substitution that Phase 10.9.1 actually measured — Orca's
 * programdata filed under Raydium's program id — because the record and the artifact moved
 * together and agreed perfectly.
 *
 * The online path had already been repaired (R42–R44). This is the offline half, and it
 * closes the same hole the same way: derive the expected address from **configuration**,
 * and compare the artifact to that.
 *
 * ## Why the derivation and the pinned address are both used
 *
 * `programDataAddress` is not redundant with the derivation. If only the derivation were
 * used, a deriver that silently returned a wrong-but-stable value would move the expected
 * address to whatever the artifact claimed; if only the pinned address were used, the file
 * would be trusting a string a human typed. Requiring both to agree, and then the artifact
 * to equal that agreed value, means a defect has to appear in two places at once.
 *
 * ## Why every unanswerable case is `unknown` and never `pass`
 *
 * The requirement is explicit that a check which cannot be performed must fail closed with
 * an explicit reason. There are four such cases here, and they are reported separately
 * because they send a reader to different places:
 *
 *   no program expectation          the configuration does not name this program
 *   no deriver                      the caller was never wired for derivation
 *   derivation refused              the deriver rejected the inputs
 *   pinned address contradicts it   the configuration disagrees with itself
 *
 * All four block. `not-applicable` is returned only for evidence that is not a
 * `program-deployment`, where the question genuinely does not arise — and that is decided
 * by `kind`, not by a caller choosing to skip.
 */
import { digestWith } from "../hash/digest.js";
import type { Hasher } from "../hash/digest.js";
import { check, requestOf, valueOf } from "./verify-vocabulary.js";
import {
  UPGRADEABLE_LOADER,
  deriveProgramDataAddress,
  isProgramDataAccount,
  requestAddressOf,
} from "./program-identity.js";
import type { Check, Expectations, ProgramExpectation } from "./verify-vocabulary.js";

/** The id this check reports under. Stable, so two runs are diffable. */
export const PROGRAM_IDENTITY_ID = "program-identity";

/**
 * Fails when the artifact is not the programdata account of the configured program.
 *
 * `deriver` is typed `unknown` for the same reason `hasher` is on every other check: a
 * caller can pass anything, and a non-function must be a reported `unknown` rather than a
 * `TypeError` a caller reads as "no answer".
 *
 * `hasher` is required, not optional, because the payload digest is the half of this
 * check that a substitution cannot satisfy. A caller who wants identity verified must be
 * able to hash, and there is no useful degraded mode where they cannot.
 */
export function programIdentityCheck(
  artifact: unknown,
  expectations: Expectations,
  deriver: unknown,
  hasher: Hasher,
): Check {
  if (expectations.kind !== "program-deployment") {
    return check(PROGRAM_IDENTITY_ID, "not-applicable", "not a program-deployment artifact");
  }

  const program = expectations.program;
  if (program === null) {
    return check(PROGRAM_IDENTITY_ID, "unknown", "no program expectation was supplied for this artifact");
  }

  const derived = deriveProgramDataAddress(deriver, program.programId, program.loaderProgramId);
  if (derived === null) {
    return check(PROGRAM_IDENTITY_ID, "unknown", noDerivationDetail(deriver));
  }
  if (program.programDataAddress !== null && program.programDataAddress !== derived) {
    return check(
      PROGRAM_IDENTITY_ID,
      "fail",
      "the pinned programdata address is not the one the declared program id and loader derive",
    );
  }

  return addressVerdict(artifact, program, derived, hasher);
}

/**
 * The reason a derivation did not happen, said plainly enough to act on.
 *
 * "No deriver" and "the deriver threw" are the same finding for the verdict — the address
 * is unknown — but they are different defects for the operator, so the detail separates
 * them while the state stays `unknown` for both.
 */
function noDerivationDetail(deriver: unknown): string {
  return typeof deriver === "function"
    ? "the injected deriver did not return an address for these inputs"
    : "no program-address deriver was supplied";
}

/** The verdict once the expected address is known. */
function addressVerdict(
  artifact: unknown,
  program: ProgramExpectation,
  derived: string,
  hasher: Hasher,
): Check {
  const observed = requestAddressOf(artifact);
  if (observed === null) {
    return check(PROGRAM_IDENTITY_ID, "fail", "artifact has no request.address");
  }
  if (observed !== derived) {
    return check(PROGRAM_IDENTITY_ID, "fail", mismatchDetail(program, observed, derived));
  }

  return digestVerdict(artifact, program, hasher);
}

/**
 * The payload half: the bytes at the derived address must be the bytes configuration pins.
 *
 * ## Why this is inside `program-identity` and not left to `byte-integrity`
 *
 * `byte-integrity` compares the artifact to the record's digest, and both came from the
 * capture. It cannot fail for a substitution that moved the artifact and the record
 * together. This comparison is against a value fixed in configuration, so a forger who
 * claims a different program's address — which is the only way to be *selected* as that
 * program — must also produce that program's bytes. Orca's programdata under Raydium's
 * address fails here and nowhere else.
 *
 * `unknown` when the pin is absent, because a digest nobody declared is not a pass. That
 * blocks, which is the intended cost of not pinning: the operator either pins the value or
 * accepts that this half of the claim was never checked.
 */
function digestVerdict(artifact: unknown, program: ProgramExpectation, hasher: Hasher): Check {
  if (program.programDataHash === null) {
    return check(
      PROGRAM_IDENTITY_ID,
      "unknown",
      `no programdata digest is pinned for ${program.programId}; substitution cannot be detected`,
    );
  }

  const data = programDataOf(artifact);
  if (data === null) return check(PROGRAM_IDENTITY_ID, "fail", "artifact has no programdata payload");

  const observed = digestOrNull(hasher, data);
  if (observed === null) return check(PROGRAM_IDENTITY_ID, "fail", "programdata payload is not hashable");
  if (observed !== program.programDataHash) {
    return check(
      PROGRAM_IDENTITY_ID,
      "fail",
      `programdata digest does not match the bytes pinned for ${program.programId}`,
    );
  }

  return ownerVerdict(artifact, program);
}

/** A canonical digest of a value, or `null` when the hasher refuses it. */
function digestOrNull(hasher: Hasher, value: unknown): string | null {
  try {
    return digestWith(hasher, value);
  } catch {
    return null;
  }
}

/**
 * The mismatch, with both addresses in it.
 *
 * A reader who sees only "the address is wrong" cannot tell a wrong program id from a
 * wrong loader from a substituted artifact, and those have different remedies. Naming both
 * sides makes the report diagnose itself.
 */
function mismatchDetail(program: ProgramExpectation, observed: string, derived: string): string {
  return `request.address ${observed} is not ${derived}, the programdata account of ${program.programId} under ${program.loaderProgramId}`;
}

/**
 * The loader half: the account at the derived address must be owned by the declared loader.
 *
 * Separate from the address because they are different facts. An address can be right
 * while the account at it belongs to something else, and that is exactly what a capture of
 * the wrong account — or an artifact whose `request` and `response` describe different
 * reads — looks like.
 */
function ownerVerdict(artifact: unknown, program: ProgramExpectation): Check {
  const owner = valueOf(artifact)?.owner;
  if (typeof owner !== "string") {
    return check(PROGRAM_IDENTITY_ID, "fail", "artifact has no owner string");
  }
  if (owner !== program.loaderProgramId) {
    return check(
      PROGRAM_IDENTITY_ID,
      "fail",
      `account owner ${owner} is not the declared loader ${program.loaderProgramId}`,
    );
  }

  return tagVerdict(artifact, program);
}

/**
 * The layout half, asked only for the loader whose layout this code knows.
 *
 * The `ProgramData` enum tag is the upgradeable loader's account layout, not a universal
 * one. Asking a different loader's account for it would refuse a valid capture over a
 * field that loader never writes, which is why the online rule scopes it the same way.
 */
function tagVerdict(artifact: unknown, program: ProgramExpectation): Check {
  if (program.loaderProgramId !== UPGRADEABLE_LOADER) {
    return check(
      PROGRAM_IDENTITY_ID,
      "pass",
      `account is the programdata account of ${program.programId} under ${program.loaderProgramId}`,
    );
  }
  if (!isProgramDataAccount(artifact)) {
    return check(
      PROGRAM_IDENTITY_ID,
      "fail",
      "payload does not begin with the upgradeable loader's ProgramData tag",
    );
  }

  return check(
    PROGRAM_IDENTITY_ID,
    "pass",
    `account is the programdata account of ${program.programId} under ${program.loaderProgramId}`,
  );
}

/**
 * The programdata payload text, for a caller that needs to hash it independently.
 *
 * Exported so `verify-evidence.mjs` does not reach into `response.result.value.data` by
 * hand. Two readers of that path is how the record and the verifier come to disagree about
 * what "the data field" means, and the whole point of this module is one reading.
 */
export function programDataOf(artifact: unknown): string | null {
  const data = valueOf(artifact)?.data;

  return typeof data === "string" ? data : null;
}

/** The address the artifact was requested against, for a report that names it. */
export function requestedAddressOf(artifact: unknown): string | null {
  const address = requestOf(artifact)?.address;

  return typeof address === "string" ? address : null;
}
