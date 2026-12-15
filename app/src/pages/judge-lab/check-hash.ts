/**
 * Checks 5 and 6: the two hashes.
 *
 * ## Which hasher, and why it is not `crypto.subtle`
 *
 * The brief asks for the browser to do the hashing, and it does — but with
 * `core/hash/sha256.ts`, not WebCrypto. `Hasher` is a synchronous `(input) => string`
 * because it is called inside pure functions, and `crypto.subtle.digest` is
 * asynchronous. Widening the type to accept a promise would make the engine, the
 * receipt builder, the verifier and the whole test suite async to satisfy one
 * screen.
 *
 * The pure-TS implementation is not a substitute for the real thing: it is the same
 * function `scripts/verify.mjs` bundles into `dist/engine.mjs`, so the hash on this
 * page is the hash a judge's terminal prints. `tests/unit/hash/sha256.test.ts` pins
 * it against the FIPS vectors and against `node:crypto` at the padding boundaries.
 *
 * ## Why check 6 now asks the server instead of minting a receipt
 *
 * This row used to call `simulate` and then `buildIssuanceReceipt` in the browser.
 * It was gated — it called `requireRun` first, so a refused gate produced a red row
 * — but gating a browser-side issuance is a convention, not a boundary: the same
 * imports were reachable by any other module, and a modified client could skip the
 * `requireRun` call entirely. WS-1's architecture check now forbids `app/` from
 * importing the receipt builder at all, and this row asks
 * `/api/simulation/run` instead.
 *
 * The check's *claim* is unchanged and, if anything, stronger: the receipt it
 * replays is one the trusted boundary actually issued, so a green row means the
 * server's receipt reproduces its own hash — which is exactly what
 * `scripts/verify.mjs` will do with the same file.
 *
 * ## Why the gate is still read here
 *
 * The row reports *why* it cannot run in the pool's own terms rather than as a
 * failed HTTP call. The gate is a courtesy for the sentence; the server decides.
 *
 * ## Why that gate is not a second opinion
 *
 * `target.gate` is the answer `POST /api/simulation/authorize` returned for this pool, computed
 * by the same `authorizeSimulation` the run route uses. It used to be computed here, from the
 * raw committed `registry.json` — which never carries the deployment's freshness policy — so
 * this row reported R36 for every pool while the server would have authorized. The check reads
 * the server's decision now, so its sentence and the run's refusal are one answer.
 */
import { recomputeReceipt } from "../../../../application/replay-receipt.js";
import { gateRefusal, requireRun } from "../../../../core/engine/gate/require-run.js";
import { digestWith } from "../../../../core/hash/digest.js";
import { snapshotHashPayload } from "../../../../core/hash/snapshot-payload.js";
import { requestRun } from "../../state/simulation-client.js";
import { refusalProse } from "../../state/refusal-prose.js";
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
      `${describePool(target)}/${target.date}: recomputing the ` +
      `canonical hash of the committed file gives ${computed}, stored ${stored}.`,
  };
}

/**
 * Check 6 — an issued receipt must reproduce its own hash.
 *
 * The row asks the trusted boundary for a run and replays the receipt it returned.
 * That makes the row a check of the *production* path rather than of a browser
 * copy of it: if the server's receipt does not reproduce its own hash, the same
 * receipt would fail `scripts/verify.mjs` on a judge's machine.
 */
async function checkRecompute(context: JudgeContext): Promise<CheckOutcome> {
  const target = context.targets[0];
  if (target === undefined) return cannotRun("No committed snapshot is loaded.");

  const refusal = gateRefusal(target.gate);
  if (refusal !== null) return cannotRun(refusalSentence(target, refusal));

  return verdict(context, target);
}

/** The refusal, as one sentence naming the pool, the reason and the rule. */
function refusalSentence(
  target: JudgeTarget,
  refusal: { readonly rule: string; readonly reason: string },
): string {
  return (
    `Cannot issue a receipt for ${describePool(target)}: ${refusalProse(refusal.reason)} ` +
    `(rule ${refusal.rule}). No receipt is minted without a classification.`
  );
}

/**
 * Asks the boundary for a run, then replays the receipt it issued.
 *
 * The two halves use different code on purpose: the server issued the receipt and
 * hashed the payload it built, and `recomputeReceipt` re-derives the payload from
 * the receipt's own fields. A receipt that came back with a field dropped fails
 * here, which is the C2 control — and it now fails for the receipt a user would
 * actually hold, not for one this page fabricated.
 */
async function verdict(context: JudgeContext, target: JudgeTarget): Promise<CheckOutcome> {
  // Read first, so the row reports the pool's own refusal rather than an HTTP
  // status. The value authorizes nothing: it is not sent with the request.
  requireRun(target.gate);

  const outcome = await requestRun({
    pool: target.snapshot.pool.address,
    date: target.date,
    params: target.params,
  });

  if (!outcome.ok) {
    return cannotRun(
      `The simulation service refused this run for ${describePool(target)}: ` +
        `${outcome.message}. No receipt is minted without a classification.`,
    );
  }

  const { receipt } = outcome.run;
  if (!("authorization" in receipt)) {
    return cannotRun("The simulation service returned a legacy receipt, which cannot be replayed.");
  }

  const replay = recomputeReceipt({ receipt, result: outcome.run.output, hasher: context.hasher });
  if (replay.kind === "malformed") {
    return cannotRun(`The issued receipt could not be replayed: ${replay.problems.join("; ")}.`);
  }

  return agreement(replay.resultHash, receipt);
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
