/**
 * R03, R36–R40: the clock, the age limit, the expiry, and the refresh.
 *
 * ## Why R37 runs before R38
 *
 * A timestamp that cannot be parsed cannot be compared to a limit. Phase 3.11
 * measured that the first draft compared first and reported "stale", so a
 * **corrupt** record and an **old** record produced the same refusal — and a
 * reader who sees "stale" goes looking for fresher evidence when what they have
 * is a broken file. R37 gets its own id so the two are never confused.
 *
 * `Date.parse("2026-02-30T00:00:00Z")` returns the instant for **March 2**. It
 * does not fail. `isStrictInstant` is what rejects it, by round-tripping the
 * components through `Date.UTC`.
 *
 * ## Why the age limit has no default
 *
 * Phase 3.12 §5.6 ratifies the **mechanism** — an age limit is required, and it is
 * keyed off `evidence.kind` — and explicitly does not ratify the **number**. Any
 * finite limit is a policy choice, not a safety property: a pool account can be
 * closed one second after a valid observation. So an unset limit is R36 and
 * refuses everything, which is the contract working rather than a gap.
 *
 * ## Why the intervals are half-open
 *
 * Two implementers must not differ by one instant. Fresh iff `asOf < observedAt +
 * limit`; at the boundary the evidence is stale. Same for expiry: `asOf <
 * expiresAt`, and equality is expired. Both are asserted at the exact boundary,
 * because a boundary tested only on either side of is not specified at all.
 */
import { isStrictInstant } from "../time/strict-instant.js";
import { refusalOf } from "./rules.js";
import { ageExceeded, freshnessPolicyOf, skewExceeded } from "./freshness-policy.js";
import { chain, isRecord, passed, stopped } from "./guards.js";
import type { FreshnessKind } from "./freshness-policy.js";
import type { Stage } from "./guards.js";
import type { EvidenceContext, TimestampContext } from "../types/registry.js";

/**
 * R03: the clock may not be behind the evidence it is asked to judge.
 *
 * `asOf < max(evidence.observedAt, programEvidence.observedAt)` is a category
 * error, not staleness: the caller is asking whether evidence from the future is
 * fresh. Phase 3.12 §5.2 names it `clock-behind-evidence` because "stale" would
 * send a reader to the wrong remedy.
 *
 * ## Why this rule reads the skew allowance
 *
 * It did not, and that made the operator's allowance unreachable. The sequence was:
 * R03 refused **any** `observedAt` later than `asOf`, so an artifact dated 30 seconds
 * ahead of the clock stopped here — while the allowance that exists precisely to
 * tolerate a slightly fast capture clock was only consulted later, inside R36/R38,
 * which could therefore never run for that artifact. Measured: a fixture with a
 * 60-second allowance and evidence one day ahead refused `R03`, and evidence 30
 * seconds ahead (inside the allowance) refused `R03` too. So `AMBANG_CLOCK_SKEW_SECONDS`
 * was documentation, not a control.
 *
 * The allowance now applies here, which is where the question is actually asked. The
 * two rules keep distinct jobs:
 *
 *   - **R03** is about the *caller*: judging evidence at an instant before the evidence
 *     exists is a category error, and it is reported as one.
 *   - **R38** is about the *artifact*: dated ahead of the clock by more than the
 *     deployment allows is evidence outside the window it may occupy.
 *
 * A caller who is genuinely behind the evidence by more than the allowance still gets
 * R03, so the category error is not silently absorbed. What changed is that the
 * tolerance the operator configured is honoured rather than pre-empted.
 *
 * A timestamp that is not strict is **skipped** rather than compared. R37 owns
 * malformed timestamps, and comparing a `NaN` here would silently pass the check.
 */
export function checkClockNotBehind(context: EvidenceContext): Stage<EvidenceContext> {
  const stamps = [context.evidence.observedAt, context.programEvidence?.observedAt];
  const newest = stamps
    .filter((value) => isStrictInstant(value))
    .map((value) => Date.parse(value))
    .reduce((left, right) => Math.max(left, right), 0);

  // The allowance is a policy document, so it is read through the same validated parser
  // R36 uses. A policy that cannot be parsed leaves this rule with no tolerance, which is
  // the fail-closed direction: R36 will refuse the run with the parse reason.
  const allowance = allowanceSeconds(context.registry.freshnessPolicy);

  if (Date.parse(context.asOf) < newest - allowance * 1000) return stopped(refusalOf("R03"));

  return passed(context);
}

/**
 * The configured skew allowance in seconds, or `0` when no valid policy exists.
 *
 * `0` rather than a default because this module must not choose a tolerance: an
 * unconfigured deployment gets no allowance and R36 refuses it by name, which is the
 * same fail-closed contract the age limit follows.
 */
function allowanceSeconds(raw: unknown): number {
  const outcome = freshnessPolicyOf(raw);

  return outcome.ok ? outcome.policy.maxClockSkewSeconds : 0;
}

/**
 * R37: every timestamp the classification parses is a strict instant.
 *
 * Proven here for both, so R38 and R39 can compare without re-checking and
 * without a cast: the context carries them as strings from this point on.
 */
export function checkTimestamps(context: EvidenceContext): Stage<TimestampContext> {
  const observedAt = context.evidence.observedAt;
  if (!isStrictInstant(observedAt)) return stopped(refusalOf("R37", "evidence.observedAt"));

  const expiresAt = context.entry.expiresAt;
  if (expiresAt !== null && !isStrictInstant(expiresAt)) {
    return stopped(refusalOf("R37", "entry.expiresAt"));
  }

  return passed({ ...context, observedAt, expiresAt: expiresAt === null ? null : expiresAt });
}

/**
 * R36/R38: the evidence kind has a configured limit, and the evidence is inside it.
 *
 * The limit is looked up from `evidence.kind` — the record that owns the bytes.
 * There is no entry field to swap, because the entry has no such field at all.
 *
 * ## What changed in Phase 10.9.8, and why
 *
 * The old body aged `pool-selector` only and skipped `program-deployment` entirely, on the
 * argument that a deployment observation does not go stale the way a pool's account state does
 * and that R35's digest comparison governs it instead. The first half is true; the second is a
 * category error, because R35 bounds *identity* and not *currency*. A program whose bytes still
 * hash to the recorded digest can still have been observed so long ago that nobody can say the
 * deployment is the one running now. So both kinds are now aged, from a policy that must name
 * both — see `freshness-policy.ts` for the shape and for why this module does not choose the
 * values.
 *
 * The refusal ids are unchanged. `R36` still means "no usable limit is configured" and `R38`
 * still means "the evidence is outside its limit", because a reader who has learned those two
 * sentences should not have to relearn them; what changed is the policy they are decided
 * against, and the fact that a *partial* policy is now `R36` rather than a silent pass for the
 * kind it omitted.
 *
 * ## Why the skew check is here and not in R03
 *
 * R03 refuses a caller asking about evidence from the future. A future-dated *artifact* is a
 * different thing: it passes every age limit trivially, because its age is negative. The skew
 * allowance is the only bound on that, and it belongs with the age check because both are
 * questions about the same pair of instants. A record beyond the allowance is `R38` — it is
 * evidence outside the window it is allowed to occupy, just on the other side.
 */
export function checkAgeLimit(context: TimestampContext): Stage<TimestampContext> {
  const outcome = freshnessPolicyOf(context.registry.freshnessPolicy);
  if (!outcome.ok) return stopped(refusalOf("R36", outcome.reason));

  const policy = outcome.policy;
  const kind = kindOf(context.evidence.kind);
  if (kind === null) return stopped(refusalOf("R36", "freshness-policy-kind-unknown"));

  if (skewExceeded(policy, context.asOf, context.observedAt).exceeded) {
    return stopped(refusalOf("R38", "evidence-from-the-future"));
  }

  if (ageExceeded(policy, kind, context.asOf, context.observedAt)) return stopped(refusalOf("R38"));

  return passed(context);
}

/**
 * The evidence kind as a freshness kind, or `null` when the policy has no entry for it.
 *
 * A kind this module does not know is `R36`, not a pass: a new evidence kind added without a
 * freshness limit would otherwise be the one kind nobody ages, and it would be the kind nobody
 * noticed.
 */
function kindOf(kind: unknown): FreshnessKind | null {
  return kind === "pool-selector" || kind === "program-deployment" ? kind : null;
}

/**
 * R39: the evidence is inside its hard expiry.
 *
 * Half-open: `expiresAt === asOf` is expired. A `null` expiry means the record
 * carries no hard deadline and the age limit is the only bound.
 */
export function checkExpiry(context: TimestampContext): Stage<TimestampContext> {
  if (context.expiresAt === null) return passed(context);
  if (Date.parse(context.asOf) >= Date.parse(context.expiresAt)) return stopped(refusalOf("R39"));

  return passed(context);
}

/**
 * R40: the last refresh did not fail.
 *
 * `lastRefresh` is a claim nobody is accountable for while U7 is open, so R40 is
 * the only check on it: a recorded failure refuses, and so does a malformed
 * record. A missing status is not "ok" — it is a record that cannot say it
 * succeeded, and failing closed is the only honest reading.
 */
export function checkRefresh(context: TimestampContext): Stage<TimestampContext> {
  const lastRefresh = context.entry.lastRefresh;
  if (lastRefresh === null) return passed(context);

  const status = isRecord(lastRefresh) ? lastRefresh.status : "malformed";
  if (status !== "ok") return stopped(refusalOf("R40"));

  return passed(context);
}

/**
 * Phase 2b — R03, R37, R36, R38, R39, R40.
 *
 * R03 leads because it needs only timestamps, and a clock behind the evidence is a
 * category error rather than a staleness finding: the caller is asking whether
 * evidence from the future is fresh. R37 then proves the timestamps are real before
 * R38 and R39 compare them, so a corrupt record is never reported as an old one.
 */
export function checkFreshness(context: EvidenceContext): Stage<TimestampContext> {
  return chain(checkClockNotBehind(context), (clocked) =>
    chain(checkTimestamps(clocked), (stamped) =>
      chain(checkAgeLimit(stamped), (aged) =>
        chain(checkExpiry(aged), (live) => checkRefresh(live)),
      ),
    ),
  );
}
