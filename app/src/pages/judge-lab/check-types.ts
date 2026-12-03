/**
 * What a check is, and what running one produces.
 *
 * ## Why a check returns data instead of throwing
 *
 * A check that throws is a check whose failure the page has to reconstruct from an
 * exception message. Every outcome here carries `passed`, the measured value, what
 * would have made it pass, and one sentence of detail — so a red row says why it is
 * red without the reader opening the console. A check that cannot even run (a
 * missing snapshot, a refused parameter) is still an outcome, not a crash.
 *
 * ## Why `actual` and `expected` are strings
 *
 * They are displayed, and they are the two halves of the claim: "the engine produced
 * −5.72%" against "the closed form is −5.72%". Keeping them as formatted text means
 * the row cannot print a raw float with seventeen digits, and it keeps the formatting
 * decision (`en-US`, percent versus USD) in the check that knows which unit it
 * measured.
 */
import type { Hasher } from "../../../../core/hash/digest.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** One committed snapshot, with the position the product would default to on it. */
export type JudgeTarget = {
  readonly snapshot: Snapshot;
  readonly params: SimParams;
};

/** Everything the six checks are allowed to read. */
export type JudgeContext = {
  readonly targets: readonly JudgeTarget[];
  readonly config: AmbangConfig;
  readonly hasher: Hasher;
};

export type CheckOutcome = {
  readonly passed: boolean;
  /** What the engine produced, formatted. */
  readonly actual: string;
  /** What would make it pass, formatted. */
  readonly expected: string;
  /** One sentence naming the pool and the numbers behind the claim. */
  readonly detail: string;
};

export type JudgeCheck = {
  readonly id: string;
  /** The claim, as a row title. */
  readonly name: string;
  /** Why this check is worth running, in one clause. */
  readonly why: string;
  /**
   * The check itself.
   *
   * Allowed to be async because `verifyResult` is: the verification use case is
   * async so a real adapter could read a snapshot from disk. The runner awaits
   * either form, so a synchronous check pays nothing for it.
   */
  readonly run: (context: JudgeContext) => CheckOutcome | Promise<CheckOutcome>;
};

/**
 * The refusal a check returns when the context cannot support it.
 *
 * Shared so all six rows fail the same way. A check that reported `passed: false`
 * with `actual: "—"` and no sentence would be indistinguishable from a check that
 * genuinely measured a wrong value.
 */
export function cannotRun(reason: string): CheckOutcome {
  return { passed: false, actual: "—", expected: "a committed snapshot to check", detail: reason };
}

/** The pool's name and DEX, for a detail sentence. */
export function describePool(target: JudgeTarget): string {
  const { name, dex } = target.snapshot.pool;
  return dex === null ? name : `${name} (${dex})`;
}
