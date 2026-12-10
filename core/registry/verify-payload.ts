/**
 * The check that asks whether a pool account's **payload** has an independent anchor.
 *
 * ## The defect this closes, stated exactly
 *
 * Phase 10.9.3 measured it (§5 of that report): a pool artifact whose address *is* in
 * `config/registry-expectations.json` `accounts`, carrying the configured `owner`,
 * `space` and `discriminator` and an **arbitrary payload** with a regenerated record
 * digest, passed every check and the verifier printed `1/1 verified`, exit 0.
 *
 * The three facts that were checked are public. Anyone can read them off chain with one
 * `getAccountInfo` call and copy them into a file. So the checks that consumed them
 * established that the artifact **agrees with configuration about three copyable
 * facts** — not that its bytes came from the account at that address. Every check in
 * `verify-artifact.ts` compares the artifact to a value an attacker can also obtain.
 *
 * ## Why this is a *question*, and why its unanswerable state blocks
 *
 * The program path does not have this hole because `programs[id].programDataHash` pins
 * the programdata bytes (R35 online, `program-identity` offline). A forger claiming a
 * program's address must then produce that program's bytes.
 *
 * For a pool account no such value is pinned. The question "are these the account's
 * bytes?" is therefore **asked and cannot be answered** — which is `unknown` under this
 * contract, and `unknown` blocks. That is not a new policy: it is what
 * `verify-vocabulary.ts` already means by `unknown`, and it is what
 * `verify-artifact.ts`'s `notEstablished` already admitted in words while `verified`
 * said `true`. This check makes the verdict agree with the disclaimer.
 *
 * ## What a pin would and would not establish, so nobody mistakes this for a fix
 *
 * When `expectedPayloadHash` **is** supplied, this check compares
 * `sha256(canonicalize(payloadText))` to it — the same convention R35 uses for
 * programdata, so there is one digest rule in the repository rather than two. A
 * mismatch is `fail`; a match is `pass`.
 *
 * A pass then establishes: *these bytes are the bytes configuration pins for this
 * account*. It does **not** establish that the pin is the chain's current state, and
 * it does not survive the account changing. For a pool account that is a real limit,
 * not a technicality: `PoolState`/`Whirlpool`/`LbPair` are **hot mutable** — reserves,
 * tick arrays and fee-growth change on every swap. Pinning one would be stale almost
 * immediately, which is why the expectation file pins no pool payload today and why
 * `docs/PHASE_10_9_4_POOL_EVIDENCE_ADR.md` refuses to invent one.
 *
 * ## Why `not-applicable` for a deployment
 *
 * A `program-deployment` artifact's payload question is already answered inside
 * `program-identity`, against `programDataHash`. Asking it twice would let the two
 * answers disagree, and the program path is the one with a real anchor.
 */
import { digestWith } from "../hash/digest.js";
import type { Hasher } from "../hash/digest.js";
import { check, valueString } from "./verify-vocabulary.js";
import type { Check, Expectations } from "./verify-vocabulary.js";

/** The id this check reports under. Stable, so two runs are diffable. */
export const PAYLOAD_AUTHENTICITY_ID = "payload-authenticity";

/**
 * Fails closed when the pool payload has no independent anchor, and compares when it does.
 *
 * `hasher` is required for the same reason `program-identity` requires it: the half of
 * this check that a forger cannot satisfy is a digest comparison, and there is no useful
 * degraded mode where the verifier cannot hash.
 */
export function payloadAuthenticityCheck(
  artifact: unknown,
  expectations: Expectations,
  hasher: Hasher,
): Check {
  if (expectations.kind === "program-deployment") {
    return check(
      PAYLOAD_AUTHENTICITY_ID,
      "not-applicable",
      "programdata authenticity is decided by program-identity against the pinned programDataHash",
    );
  }

  if (expectations.expectedPayloadHash === null) {
    return check(PAYLOAD_AUTHENTICITY_ID, "unknown", NO_ANCHOR_DETAIL);
  }

  const data = valueString(artifact, "data");
  if (data === null) return check(PAYLOAD_AUTHENTICITY_ID, "fail", "account has no data string");

  const observed = digestOrNull(hasher, data);
  if (observed === null) {
    return check(PAYLOAD_AUTHENTICITY_ID, "fail", "account payload is not hashable");
  }
  if (observed !== expectations.expectedPayloadHash) {
    return check(
      PAYLOAD_AUTHENTICITY_ID,
      "fail",
      "payload digest does not match the bytes pinned for this account",
    );
  }

  return check(
    PAYLOAD_AUTHENTICITY_ID,
    "pass",
    "payload digest matches the bytes pinned for this account",
  );
}

/**
 * The sentence a reader gets when nothing anchors the payload.
 *
 * It names the *absence* rather than the artifact, because the artifact may be an
 * honest capture. A report that said "payload is wrong" here would accuse evidence the
 * verifier never examined; the true finding is that no configured value could have
 * detected a forged payload.
 */
const NO_ANCHOR_DETAIL =
  "no payload digest is pinned for this account, so a forged payload with a regenerated " +
  "record digest cannot be detected offline";

/** A canonical digest of the payload text, or `null` when the hasher refuses it. */
function digestOrNull(hasher: Hasher, value: unknown): string | null {
  try {
    return digestWith(hasher, value);
  } catch {
    return null;
  }
}
