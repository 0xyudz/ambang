/**
 * The four data origins, and the one predicate that decides who may say "live".
 *
 * ## Why this is a module and not a `switch` at each call site
 *
 * The product's trust argument rests on a reader being able to tell a live
 * reading from a cached one from a committed file. If each screen decided its
 * own wording, then "live" would mean whatever the most optimistic screen meant,
 * and the distinction the whole Phase 4 contract is built on would erode one
 * label at a time. So the vocabulary lives here, `ORIGIN_LABEL` is asserted by a
 * test, and `mayClaimLive` is the only function permitted to answer yes.
 *
 * ## Why `cached-live` may not claim live
 *
 * A cached response is genuine CoinGecko data, which makes calling it live feel
 * harmless. It is not: a reader told a price is live will act on it, and the
 * number may be minutes old. The cached label says what actually happened —
 * these bytes were read live at some earlier moment — without asserting that the
 * moment was now.
 *
 * ## Why `committed-snapshot` is separate from `cached-live`
 *
 * They are both "not live", but they differ in the way that matters most to a
 * judge: a committed snapshot is a file in this repository that anyone can open
 * and hash, while a cache is a process-local artifact that cannot be audited
 * after the fact. Collapsing them would let a screen imply a committed file had
 * just been fetched.
 */
import type { DataOrigin } from "../types/market-data.js";

/** The heading a surface prints for an origin. Asserted by test, so it cannot drift. */
export const ORIGIN_LABEL: Readonly<Record<DataOrigin, string>> = {
  live: "Live",
  "cached-live": "Cached live data",
  "committed-snapshot": "Committed snapshot",
  derived: "Derived",
};

/** One line a reader is told, before they read any figure. */
export const ORIGIN_DETAIL: Readonly<Record<DataOrigin, string>> = {
  live: "Read from CoinGecko during this request.",
  "cached-live":
    "Read from CoinGecko earlier and held in a cache. The figures are real; the moment is not now.",
  "committed-snapshot":
    "A recorded file in this repository, not a live reading. It can be opened and hashed by anyone.",
  derived: "Computed by Ambang from one of the other three. Not an observation.",
};

/**
 * Whether a surface may print the word "live" for this origin.
 *
 * Only `live`. This is deliberately a function rather than a comparison at each
 * call site: a test asserts the false cases, and a future origin added to the
 * union fails the exhaustive map above instead of silently defaulting to live.
 */
export function mayClaimLive(origin: DataOrigin): boolean {
  return origin === "live";
}

/**
 * Whether the origin describes a reading CoinGecko actually served.
 *
 * `derived` is excluded even when the calculation consumed live input: the
 * record itself is not an observation, and a provenance line claiming otherwise
 * would attribute Ambang's arithmetic to CoinGecko.
 */
export function isObserved(origin: DataOrigin): boolean {
  return origin === "live" || origin === "cached-live" || origin === "committed-snapshot";
}
