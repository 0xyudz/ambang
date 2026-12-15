/**
 * Constructing a verdict, with the invariant that keeps `available-with-limitations` honest.
 *
 * ## Why `withLimitations` refuses an empty list
 *
 * The status exists to say "Ambang can answer, and here is what the data cannot support". A
 * verdict with that status and no limitation is self-contradictory: it claims a caveat and
 * then declines to name one, which is worse than claiming none because a reader will assume
 * the detail is somewhere else. Throwing at construction puts the mistake in the code that
 * made it rather than on a screen where it looks like a rendering fault. This is the same
 * argument as `core/market/observed.ts` refusing a blank absent reason.
 *
 * ## Why the other constructors set `limitations: []`
 *
 * A caller cannot hand limitations to `available` or to a refusal, so "available but here is
 * a caveat" is not expressible. The only way to attach a caveat is to change the status,
 * which is the intended pressure.
 */
import type { CapabilityId, CapabilityVerdict, CapabilityStatus } from "../types/capability.js";

/** A verdict with no caveat: an answer, or a refusal, that stands on its own. */
export function verdict(
  capability: CapabilityId,
  status: CapabilityStatus,
  reason: string,
  rule: string | null = null,
): CapabilityVerdict {
  return { capability, status, reason, rule, limitations: [] };
}

/**
 * A verdict that grants the capability and names what the data cannot support.
 *
 * Throws on an empty list; see the header. The status is set here rather than passed, so a
 * caller cannot pair this constructor with `available` and produce the contradiction the
 * guard is meant to prevent.
 */
export function withLimitations(
  capability: CapabilityId,
  reason: string,
  limitations: readonly string[],
): CapabilityVerdict {
  if (limitations.length === 0) {
    throw new RangeError(
      "withLimitations() needs at least one limitation: " +
        "a caveat that names nothing is not a caveat.",
    );
  }

  return {
    capability,
    status: "available-with-limitations",
    reason,
    rule: null,
    limitations: [...limitations],
  };
}

/**
 * A verdict that grants the capability, choosing the status from whether a caveat exists.
 *
 * The one place the two granting statuses are chosen, so no capability can invent a third
 * rule for when a limitation demotes an answer.
 */
export function granted(
  capability: CapabilityId,
  reason: string,
  limitations: readonly string[],
): CapabilityVerdict {
  if (limitations.length === 0) return verdict(capability, "available", reason);

  return withLimitations(capability, reason, limitations);
}
