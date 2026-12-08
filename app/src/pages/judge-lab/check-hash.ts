/**
 * Checks 5 and 6: the two hashes.
 *
 * ## Which hasher, and why it is not `crypto.subtle`
 *
 * The brief asks for the browser to do the hashing, and it does — but with
 * `core/hash/sha256.ts`, not WebCrypto. `Hasher` is a synchronous `(input) => string`
 * because it is called inside pure functions (`buildIssuanceReceipt`,
 * `recomputeReceipt`), and `crypto.subtle.digest` is asynchronous. Widening the type
 * to accept a promise would make the engine, the receipt builder, the verifier and
 * the whole test suite async to satisfy one screen.
 *
 * The pure-TS implementation is not a substitute for the real thing: it is the same
 * function `scripts/verify.mjs` bundles into `dist/engine.mjs`, so the hash on this
 * page is the hash a judge's terminal prints. `tests/unit/hash/sha256.test.ts` pins
 * it against the FIPS vectors and against `node:crypto` at the padding boundaries.
 *
 * ## Why check 6 goes through `recomputeReceipt` rather than rebuilding the hash itself
 *
 * Phase 3.11 measured that this page and `scripts/verify.mjs` each had their own copy
 * of the rebuild, so "what payload does a receipt hash over" had two answers. The
 * rebuild now lives in `application/replay-receipt.ts`, and this row calls it. If the
 * row is green, the terminal command is green.
 *
 * ## Why this row refuses today, and why that is the honest state
 *
 * This page is the **second issuer** — Phase 3.10 missed that it mints a receipt, and
 * Phase 3.12 §3.2 named it. Under the v2 contract an issued receipt requires an
 * `Authorization`, and the only thing that can produce one is `classify()`.
 *
 * So the row reads `context.gate`, which the page computed from committed evidence
 * through `gateRun`, and it calls `requireRun` **before** the engine. When the gate
 * refuses, the row reports **cannot run**, with the rule and the reason, instead of a
 * green tick over a receipt that claims a classification nobody made.
 *
 * The alternative — minting a receipt anyway — would put a number on screen whose
 * accompanying claim is false. A red row that says why is worth more than a green one
 * that lies.
 *
 * ## Why the gate is checked here as well as in the page
 *
 * The page passes the gate through rather than pre-judging it, so the two rows that
 * need the engine report their own refusal and the four that do not still run. That
 * makes this check the only thing standing between `JudgeContext` and
 * `buildIssuanceReceipt`, which matters because `JudgeContext` is a value: a caller
 * that builds one by hand — a test, a future screen — must not be able to mint a
 * receipt by skipping the page. The check is cheap and it is the difference between a
 * boundary and a convention.
 */
import { buildIssuanceReceipt } from "../../../../application/build-receipt.js";
import { recomputeReceipt } from "../../../../application/replay-receipt.js";
import { simulate } from "../../../../core/engine/simulate.js";
import { gateRefusal, requireRun } from "../../../../core/engine/gate/require-run.js";
import { digestWith } from "../../../../core/hash/digest.js";
import { snapshotHashPayload } from "../../../../core/hash/snapshot-payload.js";
import { cannotRun, describePool } from "./check-types.js";
import type { CheckOutcome, JudgeCheck, JudgeContext, JudgeTarget } from "./check-types.js";
import type { IssuedReceipt } from "../../../../application/build-receipt.js";

/** A hash, shortened for a row that also has to fit a label. */
function shortHash(hash: string): string {
  const [algorithm = "", hex = ""] = hash.split(":");
  if (hex.length < 20) return hash;

  return `${algorithm}:${hex.slice(0, 12)}…${hex.slice(-6)}`;
}

/**
 * Check 5 — the snapshot's stored hash must be the hash of its own contents.
 *
 * This is the claim everything else rests on: if the file changed after it was
 * written, every number derived from it is unverifiable no matter how correct the
 * engine is. The row prints the stored and computed digests side by side.
 */
function checkSnapshotHash(context: JudgeContext): CheckOutcome {
  const target = context.targets[0];
  if (target === undefined) return cannotRun("No committed snapshot is loaded.");

  const computed = digestWith(context.hasher, snapshotHashPayload(target.snapshot));
  const stored = target.snapshot.canonicalHash;

  return {
    passed: computed === stored,
    actual: shortHash(computed),
    expected: shortHash(stored),
    detail:
      `${describePool(target)}/${target.snapshot.fetchedAt.slice(0, 10)}: recomputing the ` +
      `canonical hash of the committed file gives ${computed}, stored ${stored}.`,
  };
}

/**
 * Check 6 — an issued receipt must reproduce its own hash.
 *
 * This row **issues** a receipt and then replays it, which is what it always did; what
 * changed is that issuance now needs an authorization. When the gate refuses, the row
 * says so by name rather than skipping.
 */
function checkRecompute(context: JudgeContext): CheckOutcome {
  const target = context.targets[0];
  if (target === undefined) return cannotRun("No committed snapshot is loaded.");

  const refusal = gateRefusal(target.gate);
  if (refusal !== null) return cannotRun(refusalSentence(target, refusal));

  return verdict(context, target, context.now());
}

/** The refusal, as one sentence naming the pool, the reason and the rule. */
function refusalSentence(
  target: JudgeTarget,
  refusal: { readonly rule: string; readonly reason: string },
): string {
  return (
    `Cannot issue a receipt for ${describePool(target)}: ${refusal.reason} ` +
    `(rule ${refusal.rule}). No receipt is minted without a classification.`
  );
}

/**
 * Issues the receipt, then replays it and compares the two hashes.
 *
 * The two halves use different functions on purpose: issuance hashes the payload it
 * built, and replay re-derives the payload from the receipt's own fields. A receipt
 * that came back with a field dropped would fail here, which is the C2 control.
 *
 * `requireRun` is called immediately before `simulate`, so the authorization the
 * receipt carries is the one the gate proved rather than a value handed to this
 * function. A refused gate throws here, which `checks.ts` turns into a red row.
 */
function verdict(context: JudgeContext, target: JudgeTarget, asOf: string): CheckOutcome {
  const authorization = requireRun(target.gate);

  const result = simulate({
    pool: target.snapshot.pool,
    candles: target.snapshot.series.day,
    params: target.params,
    config: context.config,
    now: asOf,
    resultId: "judge-lab-recompute",
  });

  const receipt = buildIssuanceReceipt({
    resultId: "judge-lab-recompute",
    engineVersion: context.config.version,
    snapshotHash: target.snapshot.canonicalHash,
    pool: target.snapshot.pool.address,
    date: target.snapshot.fetchedAt.slice(0, 10),
    params: target.params,
    result,
    createdAt: asOf,
    authorization,
    hasher: context.hasher,
  });

  const outcome = recomputeReceipt({ receipt, result, hasher: context.hasher });
  if (outcome.kind === "malformed") {
    return cannotRun(`The issued receipt could not be replayed: ${outcome.problems.join("; ")}.`);
  }

  return agreement(outcome.resultHash, receipt);
}

/** The row, once both hashes exist. */
function agreement(computed: string, receipt: IssuedReceipt): CheckOutcome {
  const agrees = computed === receipt.resultHash;

  return {
    passed: agrees,
    actual: shortHash(computed),
    expected: shortHash(receipt.resultHash),
    detail: agrees
      ? `Issuing and replaying a ${receipt.schema} receipt reproduced ${computed} exactly, ` +
        `for mechanism ${receipt.authorization.mechanismId}.`
      : `Replay of the issued receipt disagreed: recomputed ${computed}, ` +
        `stored ${receipt.resultHash}.`,
  };
}

export const HASH_CHECKS: readonly JudgeCheck[] = [
  {
    id: "snapshot-hash",
    name: "Snapshot hash matches the committed file",
    why: "Every number derived from a file that fails its own hash is unverifiable.",
    run: checkSnapshotHash,
  },
  {
    id: "recompute-hash",
    name: "Recomputation produces the same result hash",
    why: "This is the path `npm run verify` runs, executed in the browser.",
    run: checkRecompute,
  },
];
