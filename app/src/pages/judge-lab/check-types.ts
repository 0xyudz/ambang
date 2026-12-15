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
import type { RunGate } from "../../../../core/types/authorization.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import { refusalProse } from "../../state/refusal-prose.js";

/** One committed snapshot, with the position the product would default to on it. */
export type JudgeTarget = {
  readonly snapshot: Snapshot;
  /**
   * The snapshot's catalogue day, `YYYY-MM-DD`.
   *
   * The server addresses a snapshot by the directory it lives in, so this is the value the
   * run request must carry. It is *not* re-derived from `snapshot.fetchedAt`: that is an ISO
   * instant, and slicing a day off it agrees with the directory only while the stored offset
   * is `Z`. The loader already resolved the day, so it is carried rather than recomputed.
   */
  readonly date: string;
  readonly params: SimParams;
  /**
   * The decision this target may be simulated at all.
   *
   * Carried **per target**, not once per lab run, because each target is a different
   * pool: three committed snapshots are three registries lookups and three answers.
   * A single gate on the context would authorize the first pool and then be read by
   * the other two, which is exactly the side door §7.7 exists to close.
   *
   * The type is `RunGate`, so the decision is a value a caller can read and report —
   * never a boolean, and never an authorization the caller supplied. The value itself is
   * the server's: `useJudgeTargets` asks `POST /api/simulation/authorize` for it, so a row
   * that says "cannot run" says it for the reason the server gave rather than for a
   * classification this process computed from a registry the deployment has since amended.
   */
  readonly gate: RunGate;
};

/**
 * Everything the six checks are allowed to read.
 *
 * ## Why the decision lives on the target rather than here
 *
 * The receipt row issues a receipt, and the fee rows run the engine twice per width.
 * All three are issuance-adjacent: they produce numbers a reader could mistake for an
 * authorised result. Until Stage C they asked an injected port, which meant a test
 * could hand them a grant and a page could hand them a refusal — and the difference was
 * invisible from inside a check.
 *
 * Stage C replaces the port with a decision the page computes from committed evidence
 * through `gateRun`. That decision is per pool, so it belongs on `JudgeTarget`: a check
 * that walks `context.targets` reads each pool's own answer, and `requireRun` is called
 * immediately before the engine. A refused gate cannot reach `simulate`, and a green row
 * cannot be produced from an unclassified pool.
 */
export type JudgeContext = {
  readonly targets: readonly JudgeTarget[];
  readonly config: AmbangConfig;
  readonly hasher: Hasher;
  /** The injected trusted clock, so no check reads `Date.now` itself. */
  readonly now: () => string;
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

/**
 * A refused gate, as one sentence naming the pool, the reason and the rule.
 *
 * Shared by the rows that need the engine so one refusal is not described two ways. The
 * reason comes first because it is what a reader can act on; the rule id is what makes
 * it traceable to Phase 3.12's table.
 *
 * ## Why the reason is translated here
 *
 * `refusal.reason` is the classifier's machine slug, and this page printed it verbatim:
 * `registry-trust-unverified:trust-anchor-empty (rule R49)` appeared in two of the six rows.
 * A judge reading that learns that a check failed and then gets two hyphenated tokens. The
 * translation table already existed for the same slug on every other surface, so the same
 * `refusalProse` is applied here — an unrecognised reason passes through unchanged, so this
 * cannot invent an explanation the classifier did not give.
 */
export function refusedSentence(
  target: JudgeTarget,
  refusal: { readonly rule: string; readonly reason: string },
): string {
  return `Cannot run the engine for ${describePool(target)}: ${refusalProse(refusal.reason)} (rule ${refusal.rule}).`;
}
