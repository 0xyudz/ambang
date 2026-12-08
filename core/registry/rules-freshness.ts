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
import { DAY_MS, chain, isRecord, passed, stopped } from "./guards.js";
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
 * A timestamp that is not strict is **skipped** rather than compared. R37 owns
 * malformed timestamps, and comparing a `NaN` here would silently pass the check.
 */
export function checkClockNotBehind(context: EvidenceContext): Stage<EvidenceContext> {
  const stamps = [context.evidence.observedAt, context.programEvidence?.observedAt];
  const newest = stamps
    .filter((value) => isStrictInstant(value))
    .map((value) => Date.parse(value))
    .reduce((left, right) => Math.max(left, right), 0);

  if (Date.parse(context.asOf) < newest) return stopped(refusalOf("R03"));

  return passed(context);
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
 * Only `pool-selector` is aged. `program-deployment` is governed by the digest
 * comparison in R35 instead: a deployment observation does not go stale the way a
 * pool's account state does, and an age limit on it would refuse an unaudited
 * number rather than a stale fact.
 */
export function checkAgeLimit(context: TimestampContext): Stage<TimestampContext> {
  if (context.evidence.kind !== "pool-selector") return passed(context);

  const limit = context.registry.maxEvidenceAgeDays["pool-selector"];
  if (!isPositiveInteger(limit)) return stopped(refusalOf("R36"));

  if (Date.parse(context.asOf) >= Date.parse(context.observedAt) + limit * DAY_MS) {
    return stopped(refusalOf("R38"));
  }

  return passed(context);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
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
