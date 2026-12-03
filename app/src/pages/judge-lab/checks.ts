/**
 * The six checks, and the runner that times them.
 *
 * ## Why the runner is a plain function and not a hook
 *
 * The page needs three things from a run: the six outcomes, how long each took, and
 * the total. All three are data. A hook would make them a render state and the
 * assertions about them a component test; as a function, a test can run the whole
 * lab against the committed snapshots and assert every row without mounting React.
 *
 * ## Why the elapsed time is measured per check
 *
 * "Fast" is part of the claim this page makes. A single total would hide the one
 * check that sweeps 99 widths twice; the per-row number is what lets a reader see
 * that the expensive check is still under a few hundred milliseconds, and it is what
 * would show a regression if one were introduced.
 *
 * `performance.now()` is read here and only here. The engine is forbidden from
 * reading a clock, and nothing on this page feeds a timing into a number.
 *
 * ## Why a thrown check is still a row
 *
 * A check that throws must not take the other five down with it: a page that shows
 * nothing because one assertion hit an edge case is worse than a page that shows five
 * greens and one red with the message. So each run is wrapped, and the exception's
 * own message becomes the row's detail.
 */
import { FEE_CHECKS } from "./check-fee.js";
import { HASH_CHECKS } from "./check-hash.js";
import { IL_CHECKS } from "./check-il.js";
import type { CheckOutcome, JudgeCheck, JudgeContext } from "./check-types.js";

export type CheckResult = {
  readonly id: string;
  readonly name: string;
  readonly why: string;
  readonly outcome: CheckOutcome;
  /** Wall-clock milliseconds this check took, to one decimal. */
  readonly elapsedMs: number;
};

export type LabReport = {
  readonly results: readonly CheckResult[];
  readonly passed: number;
  readonly total: number;
  readonly elapsedMs: number;
};

/** All six, in the order the brief lists them. */
export const JUDGE_CHECKS: readonly JudgeCheck[] = [...IL_CHECKS, ...FEE_CHECKS, ...HASH_CHECKS];

/**
 * Runs every check against the loaded snapshots, timing each one.
 *
 * Sequential rather than concurrent: the checks are synchronous arithmetic over an
 * in-memory snapshot, so there is nothing to overlap, and a shared `performance.now()`
 * clock read concurrently would attribute the wrong time to the wrong row.
 */
export async function runLab(context: JudgeContext): Promise<LabReport> {
  const started = now();
  const results: CheckResult[] = [];

  for (const check of JUDGE_CHECKS) {
    const checkStarted = now();
    const outcome = await attempt(check, context);
    results.push({
      id: check.id,
      name: check.name,
      why: check.why,
      outcome,
      elapsedMs: round(now() - checkStarted),
    });
  }

  return {
    results,
    passed: results.filter((result) => result.outcome.passed).length,
    total: results.length,
    elapsedMs: round(now() - started),
  };
}

/**
 * One check, with its failure turned into an outcome.
 *
 * The message is the exception's own, not a rewritten one: a `RangeError` from a
 * clamp names the bound and the value, which is exactly what a reader needs to see.
 */
async function attempt(check: JudgeCheck, context: JudgeContext): Promise<CheckOutcome> {
  try {
    return await check.run(context);
  } catch (error) {
    return {
      passed: false,
      actual: "—",
      expected: "a check that runs",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

/** `performance.now()` where it exists, `Date.now()` otherwise (a test runner). */
function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

/** One decimal: a microsecond is not a claim anyone reads. */
function round(value: number): number {
  return Math.round(value * 10) / 10;
}
