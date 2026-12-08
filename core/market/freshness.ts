/**
 * Freshness: how old a reading is, and whether that counts as fresh.
 *
 * ## Why the clock is a parameter
 *
 * `core/` may not read the clock (the lint rule exists so every number the
 * product shows is reproducible). More importantly, freshness is the one claim a
 * test must be able to pin: "retrieved at T, checked at T+5min, fresh" is a
 * sentence about arithmetic, not about the wall clock. So `now` and
 * `retrievedAt` arrive as values and this module does subtraction.
 *
 * ## Why the age is measured from `retrievedAt`
 *
 * The question is "did Ambang read this just now?", not "did the pool trade just
 * now?". A deep pool with no trade for an hour is still a live reading of that
 * pool. Conflating the two would make a quiet pool look stale and a busy one
 * look fresh, which is the opposite of what the label means.
 *
 * ## Why an unparseable timestamp is `unknown` and not `stale`
 *
 * `stale` asserts that the data is old. A malformed timestamp does not support
 * that claim — it supports only "we cannot tell". Reporting the stronger of the
 * two would be a guess wearing a verdict, and the product rule is that a missing
 * value is reported with a reason rather than replaced by a confident one.
 */
import { isStrictInstant } from "../time/strict-instant.js";
import type { Freshness } from "../types/market-data.js";

/** How old a live reading may be and still be called live. */
export const DEFAULT_FRESH_FOR_MS = 5 * 60_000;

export type FreshnessInput = {
  /** ISO8601 UTC, the moment the bytes arrived. */
  readonly retrievedAt: string;
  /** ISO8601 UTC, the caller's clock. Injected so the result is reproducible. */
  readonly now: string;
  /** Readings older than this are `stale`. Defaults to five minutes. */
  readonly freshForMs?: number;
};

/**
 * Classifies one reading.
 *
 * Order matters: the timestamps are validated before any arithmetic, because
 * `Date.parse` normalises impossible dates and would otherwise turn a corrupt
 * record into a plausible age. See `core/time/strict-instant.ts`.
 */
export function classifyFreshness(input: FreshnessInput): Freshness {
  const retrieved = instantMs(input.retrievedAt);
  const now = instantMs(input.now);

  if (retrieved === null) return unknown("retrieved-at is not a valid ISO8601 UTC instant");
  if (now === null) return unknown("now is not a valid ISO8601 UTC instant");

  const ageMs = now - retrieved;
  if (ageMs < 0) return unknown("retrieved-at is in the future, so its age cannot be measured");

  const limit = input.freshForMs ?? DEFAULT_FRESH_FOR_MS;
  if (ageMs > limit) return stale(ageMs, limit);

  return { status: "fresh", ageMs, reason: null };
}

function instantMs(value: string): number | null {
  if (!isStrictInstant(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function unknown(reason: string): Freshness {
  return { status: "unknown", ageMs: null, reason };
}

function stale(ageMs: number, limitMs: number): Freshness {
  return {
    status: "stale",
    ageMs,
    reason: `Read ${describeAge(ageMs)} ago, outside the ${describeAge(limitMs)} freshness window.`,
  };
}

/** Whole minutes where possible, so the sentence reads like English. */
function describeAge(ms: number): string {
  if (ms < 60_000) return `${String(Math.round(ms / 1_000))}s`;
  if (ms < 3_600_000) return `${String(Math.round(ms / 60_000))} min`;
  return `${String(Math.round(ms / 3_600_000))} h`;
}
