/**
 * An in-memory cache that remembers *when* it read something, and says so.
 *
 * ## Why this is not a `Map`
 *
 * A cache without a retrieval instant cannot answer the only question the
 * product asks of it: is this figure a live reading? Storing the value alone
 * would force every caller to guess the age, and a caller under pressure guesses
 * "fresh". So an entry is `{ record, retrievedAt }`, the record's own `origin` is
 * rewritten to `cached-live` on the way out, and `core/market/origin.ts` refuses
 * to let that origin print the word "live".
 *
 * ## Why the clock is injected
 *
 * Two reasons, and the second is the important one. Tests must be able to pin
 * freshness without sleeping. And `core/` may not read the clock, so a
 * freshness rule that called `Date.now()` internally could not be reused by the
 * pure layer at all — the rule would have to be reimplemented there, and the two
 * copies would drift. Here the clock is a parameter with a default of `Date.now`,
 * and the default lives in `adapters/`, which is allowed to read it.
 *
 * ## Why the cache never returns a `live` record
 *
 * This is the whole point. Whatever went in, whatever comes out of the cache was
 * read at some earlier moment, so it is `cached-live`. A cache that preserved
 * `origin: "live"` would launder a stale reading into a live claim, and the
 * product's promise that a cached record is never presented as live would rest
 * on every call site remembering to relabel it.
 *
 * ## Why there is no automatic expiry
 *
 * Expiry would silently drop data and turn a cache hit into a miss, which a
 * caller cannot distinguish from "the API had nothing". Instead the entry stays
 * and its freshness is *reported*; the caller decides whether a stale reading is
 * still worth showing, and the surface says how old it is. Eviction is by
 * capacity only, and it evicts the oldest entry.
 */
import type { Freshness, MarketPoolRecord } from "../../core/types/market-data.js";
import { classifyFreshness } from "../../core/market/freshness.js";

export type CacheEntry = {
  readonly record: MarketPoolRecord;
  /** ISO8601 UTC, when the record was originally read from the API. */
  readonly retrievedAt: string;
};

export type MarketCache = {
  readonly get: (key: string) => CacheEntry | null;
  readonly put: (key: string, entry: CacheEntry) => void;
  readonly size: () => number;
  readonly keys: () => readonly string[];
};

export type MarketCacheOptions = {
  /** Maximum entries held. The oldest is evicted first. */
  readonly capacity: number;
  /** Freshness window, in milliseconds, applied when a caller reads an entry. */
  readonly freshForMs?: number;
};

/**
 * A bounded cache keyed by the caller.
 *
 * Keys are opaque strings; this module never parses one. The natural key is
 * `network:address`, but keeping the choice at the call site means a caller that
 * later caches a different resource cannot end up with two conventions in one
 * map.
 */
export function createMarketCache(options: MarketCacheOptions): MarketCache {
  const entries = new Map<string, CacheEntry>();

  return {
    get(key: string): CacheEntry | null {
      const entry = entries.get(key);
      if (entry === undefined) return null;

      // Re-inserting moves the key to the end, so the eviction order is
      // least-recently-used rather than least-recently-written.
      entries.delete(key);
      entries.set(key, entry);
      return entry;
    },

    put(key: string, entry: CacheEntry): void {
      entries.delete(key);
      entries.set(key, entry);

      while (entries.size > options.capacity) {
        const oldest = entries.keys().next();
        if (oldest.done === true) break;
        entries.delete(oldest.value);
      }
    },

    size: () => entries.size,
    keys: () => [...entries.keys()],
  };
}

/**
 * Relabels a cached record for display, and re-measures its freshness.
 *
 * The returned record's `origin` is `cached-live` — always, even if the stored
 * record claimed `live`. Its `freshness` is recomputed against the caller's
 * `now`, so an entry that was fresh when stored is correctly reported as stale
 * an hour later.
 */
export function readCached(entry: CacheEntry, now: string, freshForMs?: number): MarketPoolRecord {
  return {
    ...entry.record,
    origin: "cached-live",
    freshness: classifyFreshness({
      retrievedAt: entry.retrievedAt,
      now,
      ...(freshForMs === undefined ? {} : { freshForMs }),
    }),
  };
}

/** The freshness a stored entry would have right now, without relabelling. */
export function entryFreshness(entry: CacheEntry, now: string, freshForMs?: number): Freshness {
  return classifyFreshness({
    retrievedAt: entry.retrievedAt,
    now,
    ...(freshForMs === undefined ? {} : { freshForMs }),
  });
}
