/**
 * Re-deriving every claim a captured artifact makes, from the artifact alone.
 *
 * ## Why this does not call `classify`
 *
 * `classify` answers "may this pool run", and it answers it from a registry that
 * names the evidence. That is the right question for the runtime and the wrong one
 * here. This module answers a narrower and independent question: **do the bytes in
 * this file still say what the file claims they say?** Running it does not require a
 * registry, does not produce an authorization, and cannot make a pool eligible.
 *
 * The independence is the point. If verification were a call into the same code that
 * wrote the artifact, a defect in the writer would be invisible: the check would
 * confirm the mistake. So the checks recompute from the artifact's own fields — its
 * digest, its declared address, its declared network — and compare them to
 * expectations supplied by the caller.
 *
 * ## Six questions, deliberately not merged into one verdict
 *
 * The requirement is explicit that these are different facts, and the temptation to
 * collapse them into `verified: true` is exactly the defect to avoid:
 *
 *   byte integrity     the recorded digest matches the recorded bytes
 *   source provenance  the metadata a reader needs to audit the file is present
 *   account identity   the request address is the address we meant to ask about
 *   program ownership  the account's owner is the program we expected
 *   program identity   the account is the programdata account of the configured program
 *   protocol support   the size/discriminator match a *declared* layout
 *   planner eligibility  NOT ANSWERED HERE, and never answered by this module
 *
 * Ten checks implement those questions, because three of them split in a way a reader
 * needs to see separately: `account-size` compares the payload to the **declared layout**,
 * while `space-consistency` compares the artifact to **itself** (the node's `space` field
 * against the decoded length), and `program-identity` compares the artifact to an address
 * **derived from configuration** rather than to one it carries. A forgery that relabels
 * `space` passes the first and is caught only by the second; a substitution that moves an
 * artifact and its record together passes every earlier check and is caught only by the
 * third.
 *
 * A matching SHA-256 proves only that the bytes are the bytes that were hashed. It
 * says nothing about who produced them. A matching discriminator proves only that
 * eight bytes equal eight other bytes. Both are reported as what they are, and
 * neither is promoted.
 *
 * ## What a PASS here does not mean
 *
 * It does not mean the bytes are true of the chain. A caller who can write this file
 * can write a self-consistent one. That residual is H1 (Phase 3.12 §4.7) and no
 * function in this repository closes it. `notEstablished` carries that sentence into
 * every report so a reader who sees `verified: true` has it at the same moment.
 */
import { digestWith } from "../hash/digest.js";
import type { Hasher } from "../hash/digest.js";
import {
  clusterCheck,
  decodeCheck,
  digestCheck,
  discriminatorCheck,
  identityCheck,
  ownerCheck,
  provenanceCheck,
  sizeCheck,
} from "./verify-checks.js";
import { spaceConsistencyCheck } from "./verify-space.js";
import { programIdentityCheck } from "./verify-program.js";
import { payloadAuthenticityCheck } from "./verify-payload.js";
import { addressBindingCheck } from "./verify-address-binding.js";
import type { Check, Expectations } from "./verify-vocabulary.js";

export type { Check, CheckState, Expectations } from "./verify-vocabulary.js";

export type VerificationReport = {
  /**
   * True only when every applicable check passed.
   *
   * `not-applicable` does not block, because it is a statement that this evidence
   * kind has no such question — it is decided by `kind`, not by a caller choosing to
   * skip. `unknown` **does** block: a question that was asked and not answered is
   * not an answer.
   */
  readonly verified: boolean;
  readonly checks: readonly Check[];
  /** The checks that failed or could not be answered, for a summary line. */
  readonly failures: readonly string[];
  /** The checks this evidence kind has no question for. Reported, never hidden. */
  readonly notApplicable: readonly string[];
  /**
   * What this report deliberately does not decide.
   *
   * Carried as a field rather than left to documentation so a caller that renders
   * `verified: true` has the disclaimer in hand at the same moment.
   */
  readonly notEstablished: readonly string[];
};

/**
 * The disclaimer attached to every report.
 *
 * Constants, so two runs over the same evidence produce the same words. Each line
 * names a question a reader might reasonably think a pass had answered, and says it
 * did not.
 */
const NOT_ESTABLISHED: readonly string[] = [
  "planner-eligibility: never decided by evidence verification; R31/R32/R41 do that",
  "chain-authenticity: a self-consistent artifact can be written by anyone (H1)",
  "venue-identity: an owner program address is not proof of a venue brand",
  "program-currency: program-identity binds the account to a configured program id; it does not re-read the chain (S2)",
  "payload-provenance: payload-authenticity anchors a pool payload to a pinned program deployment, which establishes the account *type*; it does not establish that these are the account's current bytes (S2), and a pool with no pinned deployment for its owner reports `unknown` and blocks",
  "payload-substitution: address-payload-binding re-derives the pool address from the payload's own seeds, and that derivation is established only for Raydium CLMM and PancakeSwap v3; for Orca Whirlpool and Meteora DLMM no derivation reproduces the captured address, so the check reports `unknown` and blocks rather than claiming a binding that was never measured",
];

/**
 * The derivation functions a verification may consume, as one parameter.
 *
 * ## Why an object rather than two more positional arguments
 *
 * `verifyArtifact` already took three arguments a reader must remember the order of, and a
 * fourth positional `unknown` (the program deriver) that every call site passed as a bare
 * function. Adding a fifth positional function would make
 * `verifyArtifact(a, e, h, deriveProgramAddress, derivePoolAddress)` a line where swapping
 * two arguments type-checks as `unknown` and silently checks nothing — the exact class of
 * mistake the fail-closed `unknown` typing was meant to prevent.
 *
 * So the derivers are named. Both stay `unknown` because a caller can pass anything, and
 * each consuming check refuses a non-function by name rather than calling it.
 */
export type VerifierDerivers = {
  /** R42's PDA deriver: `(programId, loaderProgramId) -> address`. */
  readonly deriveProgramAddress?: unknown;
  /** The pool-address deriver: `(seeds, programId) -> address`. */
  readonly derivePoolAddress?: unknown;
};

/**
 * Verifies one artifact against explicit expectations.
 *
 * Never throws. A malformed artifact produces `fail`/`unknown` checks rather than a
 * `TypeError`, because a verifier that crashes on bad input cannot distinguish
 * "corrupt" from "absent" and a caller would read the crash as "no answer".
 *
 * The checks run in a fixed order so two reports over the same evidence are diffable line
 * by line. The order is by question, not by strength of evidence: no check gates another,
 * and a failing digest does not suppress the ownership reading — a reader needs to know
 * that the bytes are wrong *and* what they claimed.
 *
 * `derivers` is optional and every field is typed `unknown` because not every caller needs
 * them: `program-identity` reads only `deriveProgramAddress`, and
 * `address-payload-binding` reads only `derivePoolAddress`. A caller that omits one gets
 * `unknown` for that check and a blocked verdict — the fail-closed reading of a check nobody
 * performed.
 */
export function verifyArtifact(
  artifact: unknown,
  expectations: Expectations,
  hasher: Hasher,
  derivers: VerifierDerivers = {},
): VerificationReport {
  const checks: readonly Check[] = [
    digestCheck(artifact, expectations, hasher),
    provenanceCheck(artifact),
    identityCheck(artifact, expectations),
    clusterCheck(artifact, expectations),
    ownerCheck(artifact, expectations),
    decodeCheck(artifact, expectations),
    sizeCheck(artifact, expectations),
    spaceConsistencyCheck(artifact, expectations),
    discriminatorCheck(artifact, expectations),
    payloadAuthenticityCheck(artifact, expectations),
    programIdentityCheck(artifact, expectations, derivers.deriveProgramAddress, hasher),
    addressBindingCheck({
      artifact,
      expectations,
      derivePoolAddress: derivers.derivePoolAddress,
    }),
  ];

  return {
    verified: checks.every((entry) => entry.state === "pass" || entry.state === "not-applicable"),
    checks,
    failures: checks
      .filter((entry) => entry.state === "fail" || entry.state === "unknown")
      .map((entry) => entry.id),
    notApplicable: checks
      .filter((entry) => entry.state === "not-applicable")
      .map((entry) => entry.id),
    notEstablished: NOT_ESTABLISHED,
  };
}

/**
 * The canonical digest of an artifact, for a caller building expectations.
 *
 * Exported so a caller does not reach for `digestWith(hasher, artifact)` and guess
 * which hasher the verifier will use. It is the same function either way, but one
 * name for it means one place to look.
 */
export function digestOf(artifact: unknown, hasher: Hasher): string {
  return digestWith(hasher, artifact);
}
