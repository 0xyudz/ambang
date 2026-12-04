/**
 * The "continue on the venue" panel, as sentences.
 *
 * ## Why this panel refuses half of what it was asked to do
 *
 * The brief's E1 is "deep link to a DEX with pool and range pre-filled". The pool
 * half works and is verified. The range half does not exist: measured on
 * 2026-12-04, five plausible parameter names were tried on Raydium and none
 * changed the range inputs, Orca's attempt left them empty, and Meteora ignored
 * them. A link that claims to pre-fill a range and silently does not would be a
 * worse outcome than a link that never claimed to, so the copy says which half is
 * carried and which is not.
 *
 * ## Why the range is printed anyway
 *
 * Because the reader still has to type it. Printing the two bounds as the same
 * strings the card used is what makes the handoff a copy rather than a
 * re-derivation, and it is why `rangePrefill` takes the card's own formatter.
 *
 * ## Why there is no routing or signing language
 *
 * Nothing here moves a token or signs anything. The panel opens a page in a new
 * tab; the reader does everything after that on the venue. A sentence implying
 * otherwise would be the product overclaiming a capability it deliberately lacks.
 */
import { labelledLine } from "./labelled-line.js";
import { formatUsdPrice } from "./usd.js";
import { rangePrefill } from "../venue/pool-url.js";
import type { PoolUrlOutcome, PoolUrlUnavailable } from "../venue/pool-url.js";
import type { Bounds } from "../engine/range/bounds.js";
import type { PoolMeta } from "../types/pool-meta.js";

/**
 * Why no link could be offered.
 *
 * A table rather than a `switch`: three reasons with sentences long enough that a
 * branch per case would exceed the complexity budget, and a table makes a new
 * reason a compile error instead of a missing case.
 */
const UNAVAILABLE_CLAIM: Readonly<Record<PoolUrlUnavailable, string>> = {
  "no-dex":
    "Not offered: the snapshot does not name this pool's venue, and guessing one would link to " +
    "the wrong product.",
  "unverified-venue":
    "Not offered: no page on this pool's venue has been verified from here. A link that might " +
    "404 is worse than no link.",
  "bad-address":
    "Not offered: the recorded address is not a valid Solana address, so no venue could resolve it.",
};

/** The heading, which states the subject is the pool and never the range. */
export const VENUE_LINK_HEADING = "Open this pool on its venue";

/**
 * The disclosure: what the link carries and what it does not.
 *
 * Stated before the link, not after it, because a reader who clicks has already
 * left. The range refusal is the part that matters — it is the half of E1 the
 * data does not support.
 */
export const VENUE_LINK_DISCLOSURE =
  "The link opens the pool's own page in a new tab. It carries the pool address only: no venue " +
  "accepts a range in its URL — measured across Orca, Raydium and Meteora — so the two bounds " +
  "below have to be typed in. Ambang does not route, sign or move anything; everything after the " +
  "click happens on the venue.";

/** The link line, when there is one. */
export function venueLinkLine(outcome: PoolUrlOutcome): string {
  if (outcome.kind === "unavailable") {
    return labelledLine("Link", UNAVAILABLE_CLAIM[outcome.reason]);
  }
  return labelledLine("Link", `${outcome.url} (opens in a new tab)`);
}

/**
 * The range line: the two bounds, and the fact that they are not in the URL.
 *
 * The verb is "type", not "confirm" or "review", because the venue opens at its
 * own default and the reader has to replace it.
 */
export function rangePrefillLine(bounds: Bounds): string {
  const prefill = rangePrefill(bounds, formatUsdPrice);
  return labelledLine(
    "Range",
    `${prefill.lower} to ${prefill.upper} — not carried in the link; the venue opens at its own ` +
      "default, so type these in",
  );
}

/** The line that says what the link is not. */
export function noRoutingLine(): string {
  return labelledLine(
    "Note",
    "this is a link, not a route: Ambang builds no transaction, signs nothing and holds no key",
  );
}

/** Every line the panel shows, in the order the reader needs them. */
export function venueLinkLines(
  pool: Pick<PoolMeta, "dex" | "address" | "name">,
  outcome: PoolUrlOutcome,
  bounds: Bounds,
): readonly string[] {
  const lines = [venueLinkLine(outcome), rangePrefillLine(bounds), noRoutingLine()];

  // The pool's name is printed so the reader can confirm the venue opened the
  // pool they were reading about, rather than a similarly named one.
  return [labelledLine("Pool", `${pool.name} (${pool.address})`), ...lines];
}
