/**
 * The receipt a simulation produces, and the two functions that can build one.
 *
 * ## What the hash covers, and what it deliberately does not
 *
 * `resultHash = sha256(canonicalize(payload))`, where the payload is the legacy
 * four keys or the v2 six. `resultId`, `createdAt`, `pool` and `date` are **outside**
 * the hash:
 *
 * - `resultId` and `createdAt` are minted per run, so hashing them would make the
 *   same computation produce a different hash on every run. The hash proves the
 *   computation, not the clock.
 * - `pool` and `date` are locators: they say which committed snapshot to read.
 *   `snapshotHash` already commits to that snapshot's full contents, so adding the
 *   locator would make the hash move if a snapshot were ever moved.
 *
 * ## Why the result is not stored in the receipt
 *
 * The receipt carries the hash, not the `SimulateOutput`. A verifier recomputes the
 * result from the committed snapshot and the params, then rebuilds the hash.
 * Storing the result and hashing it would only prove that the receipt was not
 * edited after it was written; recomputing proves that the engine actually
 * produces the number. The stronger claim is the one worth making.
 *
 * ## Why the return objects are derived from the payload
 *
 * Phase 3.11's C2: the previous builder listed its return fields as a literal, so a
 * field added to the payload was silently dropped from the receipt and the receipt
 * became unverifiable rather than merely unauthenticated. Both builders below now
 * spread the payload they hashed, so a payload key cannot be absent from the
 * receipt by omission. `readReceiptShape` enforces the same key set from the other
 * side, which is what makes the guarantee testable in both directions.
 */
import { digestWith } from "../core/hash/digest.js";
import { asAuthorization, describeAuthorizationProblems } from "../core/receipt/receipt-shape.js";
import { issuedPayload, legacyPayload } from "../core/receipt/receipt-payload.js";
import type { Hasher } from "../core/hash/digest.js";
import type { Authorization } from "../core/types/authorization.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";

/** The locator and identity fields both shapes share. */
type ReceiptBase = {
  readonly resultId: string;
  readonly engineVersion: string;
  readonly snapshotHash: string;
  /** Pool address, used to locate `data/snapshots/{pool}/{date}.json`. */
  readonly pool: string;
  /** `YYYY-MM-DD`, used to locate `data/snapshots/{pool}/{date}.json`. */
  readonly date: string;
  readonly params: SimParams;
  readonly resultHash: string;
  /** ISO8601. Outside the hash, so the hash does not move with the clock. */
  readonly createdAt: string;
};

/**
 * A receipt written before v2 existed. It has no authorization, and that is not a
 * defect: it was issued when the product made no classification claim at all.
 */
export type LegacyReceipt = ReceiptBase;

/**
 * A receipt issued under the v2 contract. The authorization is required, and it is
 * inside `resultHash`, so the claim "this pool was classified as supported" is
 * bound to the number rather than sitting beside it.
 */
export type IssuedReceipt = ReceiptBase & {
  readonly schema: "receipt/v2";
  readonly authorization: Authorization;
};

/** Either shape. A caller that only displays a receipt can take this. */
export type Receipt = LegacyReceipt | IssuedReceipt;

/**
 * Everything issuance needs. `authorization` is not optional: a v2 receipt without
 * one is unrepresentable, so there is no value to forget to pass.
 */
export type IssuanceReceiptInput = {
  readonly resultId: string;
  readonly engineVersion: string;
  readonly snapshotHash: string;
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
  readonly result: SimulateOutput;
  readonly createdAt: string;
  readonly authorization: Authorization;
  readonly hasher: Hasher;
};

/**
 * Issuance. Refuses a **malformed** authorization.
 *
 * ## What the guard checks, and what it does not
 *
 * It checks **structure and formatting**: that an authorization is present, that its
 * fields are the right types, that its digests are well-formed `sha256:` strings, and
 * that its `family` names a model the engine can run. `describeAuthorizationProblems` is
 * the whole of it.
 *
 * It does **not** establish provenance or authenticity. A hand-written authorization
 * with a plausible `registryHash` passes this guard, because there is nothing here to
 * compare that hash against — the registry is not read, no signature is verified, and
 * nothing is attested. Phase 3.12 §11.2 records that as U3/U9, both unimplemented. The
 * guard's own message therefore says *malformed*, never *invalid*, and the error below
 * names the structural problem rather than implying the authorization was checked
 * against anything.
 *
 * That is a real limit and it is load-bearing for the threat model: authorization
 * executes in the browser, so a modified client bypasses application-level enforcement
 * entirely. This guard raises the cost of a *careless* call site, not a deliberate one.
 *
 * ## Why it is still here
 *
 * Types are erased at runtime and `scripts/` is plain JavaScript. A caller that reaches
 * this function from untyped code with no authorization at all, or with a family the
 * engine cannot run, gets an error instead of a receipt. That is worth having on its own
 * terms; it is just not the same thing as authenticity.
 *
 * This is the one place a receipt is minted, which is why the guard is here rather
 * than at each call site — one guard covers every caller, present and future.
 *
 * ## Why the receipt is destructured out of the payload
 *
 * Phase 3.11's C2: the previous builder listed its return fields as a literal, so a
 * field added to the payload was silently dropped and the receipt became
 * unverifiable rather than merely unauthenticated. The fields below are therefore
 * taken **from the payload** rather than written out as literals.
 *
 * `result` is the one payload key that must not reach the receipt, because the
 * receipt carries the hash of the result and not the result itself. Destructuring
 * it away is explicit, and `tests/unit/receipt/build-receipt.test.ts` asserts the
 * receipt's key set exactly, so a payload key that stops being copied shows up as a
 * failure rather than as a quiet omission.
 */
export function buildIssuanceReceipt(input: IssuanceReceiptInput): IssuedReceipt {
  const problems = describeAuthorizationProblems(input.authorization);
  if (problems.length > 0) {
    throw new Error(
      `buildIssuanceReceipt: refusing to issue a receipt with a malformed authorization ` +
        `(${problems.join(", ")}). The guard checks structure and formatting only; it does ` +
        "not establish that the authorization came from a classification.",
    );
  }

  const payload = issuedPayload({
    engineVersion: input.engineVersion,
    snapshotHash: input.snapshotHash,
    params: input.params,
    result: input.result,
    authorization: asAuthorization(input.authorization),
  });

  const { schema, engineVersion, snapshotHash, params, authorization } = payload;

  return {
    resultId: input.resultId,
    pool: input.pool,
    date: input.date,
    createdAt: input.createdAt,
    resultHash: digestWith(input.hasher, payload),
    schema,
    engineVersion,
    snapshotHash,
    params,
    authorization,
  };
}

/**
 * Rebuilding a **legacy** receipt during verification.
 *
 * This is not issuance and cannot become it. The signature has no authorization
 * parameter, so there is no way to hand it a fresher classification, and it hashes
 * the frozen four-key payload, so it cannot emit a v2 hash even if one were passed
 * in through `fields`.
 *
 * It exists as a separate function so the hash payload has exactly one definition
 * per shape: the builder and the replay call the same `legacyPayload`.
 */
export function recomputeLegacyHash(input: {
  readonly fields: {
    readonly engineVersion: string;
    readonly snapshotHash: string;
    readonly params: SimParams;
    readonly result: SimulateOutput;
  };
  readonly hasher: Hasher;
}): string {
  return digestWith(input.hasher, legacyPayload(input.fields));
}

/**
 * Rebuilding an **issued** receipt during verification.
 *
 * The authorization comes from the receipt being replayed, never from a parameter,
 * so replay cannot be upgraded to issuance by supplying a better one. A receipt
 * whose authorization was edited does not reproduce its own hash.
 */
export function recomputeIssuedHash(input: {
  readonly fields: {
    readonly engineVersion: string;
    readonly snapshotHash: string;
    readonly params: SimParams;
    readonly result: SimulateOutput;
    readonly authorization: Authorization;
  };
  readonly hasher: Hasher;
}): string {
  return digestWith(input.hasher, issuedPayload(input.fields));
}
