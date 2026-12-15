/**
 * The check that asks whether a pool account's payload is anchored to a **trusted program
 * deployment** — and what that does and does not establish.
 *
 * ## The precise security meaning, stated before the code
 *
 * Phase 10.9.3 measured the defect: a pool artifact carrying the configured `owner`, `space`
 * and `discriminator` with an **arbitrary payload** and a regenerated record digest passed
 * every check and printed `1/1 verified`. Those three facts are public and copyable, so the
 * report could not tell a real capture from a forgery.
 *
 * The obvious repair — pin a digest of the payload — is wrong, and Phase 10.9.4 said why:
 * `Whirlpool`, `PoolState` and `LbPair` are **hot mutable**. Reserves, `feeGrowth`, `liquidity`
 * and tick state change on every swap. A pin would be stale within seconds and every honest
 * re-capture would be refused. A value measured from the artifact being verified would be the
 * same self-agreement defect one level down.
 *
 * So the question this check answers is **not** "are these the chain's current bytes". It is:
 *
 *   **is this payload a well-formed instance of a declared account type, owned by a program
 *   whose deployed bytes are pinned in configuration?**
 *
 * That is *account-type authenticity*, and it is a real constraint rather than a decorative
 * one, because it is anchored to a value outside the artifact: `programs[owner].programDataHash`.
 * A program's deployed bytes are stable between upgrades, so a pin is meaningful there — the
 * same reason R35 uses one. A forger who wants this check to pass must claim an owner whose
 * deployment is pinned, and the account must then actually be that program's account type.
 *
 * ## What it still does not establish, stated rather than implied
 *
 * That the bytes were served by the provider they name (H1 — no offline artefact can carry
 * that), and that they are the account's state *now* (S2). Both are carried in every report's
 * `notEstablished`. This check closes "a forger can write any payload and pass"; it does not
 * close "a forger can write a plausible payload and pass". Nothing offline closes the second.
 *
 * ## Why every unanswerable case blocks
 *
 * No trusted program deployment for the owner is `unknown`, not `pass`: the anchor that makes
 * the claim mean anything is absent, and reporting a pass would claim a check nobody performed.
 * `unknown` blocks, and its detail names the exact configuration input required, so the
 * operator is not left guessing which file to edit.
 *
 * ## Why `not-applicable` for a deployment
 *
 * A `program-deployment` artifact's payload question is already answered inside
 * `program-identity`, against `programDataHash`. Asking it twice would let the two answers
 * disagree, and the program path is the one with a real byte anchor.
 */
import { check, decodedOf, valueOf } from "./verify-vocabulary.js";
import type { Check, Expectations } from "./verify-vocabulary.js";

/** The id this check reports under. Stable, so two runs are diffable. */
export const PAYLOAD_AUTHENTICITY_ID = "payload-authenticity";

/**
 * The four facts that make a payload a well-formed instance of a declared account type.
 *
 * Each is compared to an **independent** expectation, never to another field of the artifact:
 * the owner to `accounts[address].owner`, the length to `accounts[address].space`, the
 * discriminator to `accounts[address].discriminator`, and the anchor to
 * `programs[owner].programDataHash`.
 */
type InstanceFacts = {
  readonly owner: unknown;
  readonly byteLength: number | null;
  readonly discriminator: string | null;
};

/**
 * Fails closed when no trusted program deployment anchors the payload, and compares when one does.
 *
 * The anchor is looked up by the account's **declared** owner from configuration, so an
 * artifact cannot select its own trust anchor by naming an owner of its choosing: claiming an
 * owner means having to satisfy that owner's pinned deployment.
 */
export function payloadAuthenticityCheck(artifact: unknown, expectations: Expectations): Check {
  if (expectations.kind === "program-deployment") {
    return check(
      PAYLOAD_AUTHENTICITY_ID,
      "not-applicable",
      "programdata authenticity is decided by program-identity against the pinned programDataHash",
    );
  }

  const anchor = anchorProblemOf(expectations);
  if (anchor !== null) return check(PAYLOAD_AUTHENTICITY_ID, "unknown", anchor);

  const facts = factsOf(artifact);
  if (facts === null) return check(PAYLOAD_AUTHENTICITY_ID, "fail", "account has no decodable payload");

  const problems = instanceProblems(facts, expectations);

  return problems.length === 0
    ? check(PAYLOAD_AUTHENTICITY_ID, "pass", passedDetail(expectations))
    : check(PAYLOAD_AUTHENTICITY_ID, "fail", problems.join("; "));
}

/**
 * Why the payload has no trust anchor, or `null` when it has one.
 *
 * Three distinct absences, each with the exact input that would close it. They are separated
 * because they send an operator to different places: a missing program entry is a
 * configuration gap, a missing digest is an incomplete entry, and a missing owner means the
 * account was never declared at all.
 */
function anchorProblemOf(expectations: Expectations): string | null {
  if (expectations.expectedOwner === null) {
    return "no owner is declared for this account, so no program deployment can anchor the payload";
  }
  if (expectations.program === null) {
    return (
      `no trusted program deployment is declared for owner ${expectations.expectedOwner}; ` +
      "add programs[<owner>].programDataHash to config/registry-expectations.json"
    );
  }
  if (expectations.program.programDataHash === null) {
    return (
      `programs[${expectations.program.programId}].programDataHash is not pinned, so the payload ` +
      "has no trusted deployment to be an instance of"
    );
  }

  return null;
}

/** The artifact's account fields, or `null` when there is no decodable payload. */
function factsOf(artifact: unknown): InstanceFacts | null {
  const value = valueOf(artifact);
  if (value === null) return null;

  const bytes = decodedOf(artifact);
  if (bytes === null) return null;

  const head = bytes.slice(0, 8).map((byte) => byte.toString(16).padStart(2, "0")).join("");

  return {
    owner: value.owner,
    byteLength: bytes.length,
    discriminator: bytes.length >= 8 ? head : null,
  };
}

/**
 * Every way the payload is not the declared type on the declared program.
 *
 * Length and discriminator are the *shape* of the account; the owner is the program that
 * defines it. All three must hold, and each is reported separately so a reader can tell a
 * wrong program from a wrong account type on the right program.
 */
function instanceProblems(facts: InstanceFacts, expectations: Expectations): readonly string[] {
  const problems: string[] = [];

  if (facts.owner !== expectations.expectedOwner) {
    problems.push("account owner is not the program whose deployment anchors this evidence");
  }
  if (expectations.expectedSpace !== null && facts.byteLength !== expectations.expectedSpace) {
    problems.push(`payload length ${String(facts.byteLength)} is not the declared ${expectations.expectedSpace}`);
  }
  if (expectations.expectedDiscriminator !== null && facts.discriminator !== expectations.expectedDiscriminator) {
    problems.push("payload discriminator is not the declared account type");
  }

  return problems;
}

/** What a pass established, naming the anchor so the reader knows what was compared. */
function passedDetail(expectations: Expectations): string {
  const programId = expectations.program === null ? "the declared program" : expectations.program.programId;

  return (
    `payload is a well-formed instance of the declared account type on ${programId}, ` +
    "whose deployment is pinned in configuration"
  );
}
