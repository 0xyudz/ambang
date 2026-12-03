/**
 * Checks 5 and 6: the two hashes.
 *
 * ## Which hasher, and why it is not `crypto.subtle`
 *
 * The brief asks for the browser to do the hashing, and it does — but with
 * `core/hash/sha256.ts`, not WebCrypto. `Hasher` is a synchronous `(input) => string`
 * because it is called inside pure functions (`buildReceipt`, `verifyResult`), and
 * `crypto.subtle.digest` is asynchronous. Widening the type to accept a promise
 * would make the engine, the receipt builder, the verifier and the whole test suite
 * async to satisfy one screen.
 *
 * The pure-TS implementation is not a substitute for the real thing: it is the same
 * function `scripts/verify.mjs` bundles into `dist/engine.mjs`, so the hash on this
 * page is the hash a judge's terminal prints. `tests/unit/hash/sha256.test.ts` pins
 * it against the FIPS vectors and against `node:crypto` at the padding boundaries.
 *
 * ## Why check 6 goes through `verifyResult` rather than rebuilding the hash itself
 *
 * `verifyResult` is the use case `npx ambang verify` runs: it hashes the snapshot,
 * re-simulates from the receipt's params, rebuilds the receipt and compares. Calling
 * it means this row exercises the verification path rather than a second
 * implementation of it. If the row is green, the terminal command is green.
 */
import { buildReceipt } from "../../../../application/build-receipt.js";
import { verifyResult } from "../../../../application/verify-result.js";
import { simulate } from "../../../../core/engine/simulate.js";
import { digestWith } from "../../../../core/hash/digest.js";
import { snapshotHashPayload } from "../../../../core/hash/snapshot-payload.js";
import { cannotRun, describePool } from "./check-types.js";
import type { CheckOutcome, JudgeCheck, JudgeContext, JudgeTarget } from "./check-types.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { VerifyResult } from "../../../../application/verify-result.js";

/**
 * Fixed id and timestamp.
 *
 * `resultId` and `createdAt` are outside `resultHash`, so any value would do — but a
 * fixed pair makes two runs byte-identical, which is what lets a reader re-run the
 * page and compare the printed hash to the one in the screenshot.
 */
const FIXED_ID = "judge-lab";
const FIXED_NOW = "1970-01-01T00:00:00.000Z";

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

/** The receipt a fixed run of one target produces. */
function fixedReceipt(context: JudgeContext, target: JudgeTarget): Receipt {
  const output = simulate({
    pool: target.snapshot.pool,
    candles: target.snapshot.series.day,
    params: target.params,
    config: context.config,
    now: FIXED_NOW,
    resultId: FIXED_ID,
  });

  return buildReceipt({
    resultId: FIXED_ID,
    engineVersion: context.config.version,
    snapshotHash: target.snapshot.canonicalHash,
    pool: target.snapshot.pool.address,
    date: target.snapshot.fetchedAt.slice(0, 10),
    params: target.params,
    result: output,
    createdAt: FIXED_NOW,
    hasher: context.hasher,
  });
}

/**
 * Check 6 — re-running the verifier must reproduce the receipt's own hash.
 *
 * Async because `verifyResult` is, even though its body has no `await`: the use case
 * is async so a real adapter can read a snapshot from disk or over the network. The
 * runner times the whole call, so the elapsed column includes it.
 *
 * ## Why the row reports the dimension that failed, not only the result hash
 *
 * `verifyResult` checks two things: that the snapshot still hashes to its recorded
 * digest, and that recomputation reproduces the receipt's `resultHash`. The verdict
 * here is `verifyResult`'s own, because the row's claim is "this is the path
 * `npx ambang verify` runs" — and that command fails if either check does.
 *
 * But the row used to print the result-hash pair unconditionally, so a snapshot
 * mismatch produced a red row showing two *identical* hashes and nothing to explain
 * them. That is the worst kind of red: a reader cannot tell what went wrong. So when
 * the snapshot is the failing half, the pair names it instead.
 */
async function checkRecompute(context: JudgeContext): Promise<CheckOutcome> {
  const target = context.targets[0];
  if (target === undefined) return cannotRun("No committed snapshot is loaded.");

  const receipt = fixedReceipt(context, target);
  const verified = await verifyResult(
    {
      readSnapshot: () => target.snapshot,
      hasher: context.hasher,
      engineVersion: context.config.version,
      config: context.config,
    },
    receipt,
  );

  return verdict(verified, receipt, target);
}

/** The row, built from the verifier's own verdict and its notes. */
function verdict(
  verified: VerifyResult,
  receipt: Receipt,
  target: JudgeTarget,
): CheckOutcome {
  const agrees = verified.computedHash === receipt.resultHash;
  const passed = verified.isMatch && agrees;

  if (passed) {
    return {
      passed: true,
      actual: shortHash(verified.computedHash),
      expected: shortHash(receipt.resultHash),
      detail:
        `Re-running the engine and rebuilding the receipt on ${describePool(target)} ` +
        `reproduced ${verified.computedHash} exactly.`,
    };
  }

  // Two different failures, two different rows. A result-hash mismatch shows the two
  // hashes; a snapshot mismatch says so, because the two hashes are equal there and
  // printing them would explain nothing.
  return {
    passed: false,
    actual: agrees ? "snapshot hash mismatch" : shortHash(verified.computedHash),
    expected: agrees ? "a snapshot matching its recorded hash" : shortHash(receipt.resultHash),
    detail: `Recomputation disagreed: ${verified.notes.join(" ")}`,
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
    why: "This is the path `npx ambang verify` runs, executed in the browser.",
    run: checkRecompute,
  },
];
