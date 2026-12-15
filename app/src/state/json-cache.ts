/**
 * One JSON file per key, fetched at most once, with rejected fetches evicted.
 *
 * ## Why this exists
 *
 * `basis-store.ts`, `exit-store.ts` and `tape-store.ts` are the same mechanism three times:
 * key a `Map` by a string, return the cached promise when one is present, otherwise start a
 * fetch and remember it, and delete the entry if it rejects. `snapshot-store.ts` has the same
 * shape for one of its two reads. The duplication is small, but the two properties it
 * carries are the kind that fail silently:
 *
 *   1. **Concurrent coalescing.** A cache answers a *later* call. It does nothing for two
 *      identical calls made in the same tick: both miss, both fetch, and the second response
 *      overwrites the first's entry. Joining the first promise is a different behaviour from
 *      caching a result, and it is invisible in any test that awaits sequentially.
 *
 *   2. **Eviction on rejection.** If a rejected promise stayed in the map, every later read
 *      of that key would receive the same stale failure and the file could never be retried —
 *      a cache of errors is the opposite of a cache. The entry is therefore deleted on both
 *      outcomes, and the next caller starts fresh.
 *
 * Both properties already held in each of the three stores; this module states them once so
 * that a fourth store cannot get one of them subtly wrong.
 *
 * ## Why the three stores were not merged into one
 *
 * `snapshot-store.ts` caches with the same map, but its `loadSnapshot` deliberately throws on
 * a 404 and names the pool and date in the message, where a scan returns `null` and names the
 * URL. `token-logo-store.ts` caches one fixed URL rather than a keyed family, and falls back
 * to an empty record instead of failing. Those are different contracts, not duplicated ones,
 * so they keep their own code. `basis-store`, `exit-store` and `tape-store` really were the
 * same three statements and are now one.
 *
 * ## What this module deliberately does not do
 *
 * It does not know which catalogue a key belongs to. The caller supplies the URL and the shape
 * check, so each store keeps its own identity, its own path, and its own error wording. A
 * helper that decided those would be a second place where the stores' contracts could drift.
 */

/**
 * A per-key cache of in-flight and settled fetches.
 *
 * `load` is the only entry point, and it always returns a promise — the cached one when a
 * read for that key is already known, otherwise a new one. Callers must not be able to
 * distinguish a first read from a repeat: both resolve to the same value, and two concurrent
 * first reads resolve to the *same* promise.
 */
export type JsonCache<T> = {
  /**
   * Reads the value for `key`, fetching it at most once at a time.
   *
   * `read` is only called on a miss, so a cached value costs no work. If `read` rejects, the
   * entry is removed before the rejection reaches the caller, so the next call retries.
   */
  readonly load: (key: string, read: () => Promise<T>) => Promise<T>;
  /** Drops every cached entry. Tests use this; nothing in the app does. */
  readonly clear: () => void;
};

/**
 * Creates an empty cache.
 *
 * A factory rather than a module-level singleton because each store needs its own key space:
 * `basis-store` and `exit-store` both key by a mint or an asset id, and two stores sharing one
 * map would collide on any key that happened to be equal in both.
 */
export function createJsonCache<T>(): JsonCache<T> {
  const entries = new Map<string, Promise<T>>();

  return {
    load(key: string, read: () => Promise<T>): Promise<T> {
      const cached = entries.get(key);
      if (cached !== undefined) return cached;

      const promise = read().catch((error: unknown) => {
        // Evicted on rejection only. A fulfilled entry stays for the life of the page, which
        // is what makes a re-render free; a rejected one must not, or the failure becomes
        // permanent and the reader has no way to retry.
        entries.delete(key);
        throw error;
      });
      entries.set(key, promise);
      return promise;
    },
    clear(): void {
      entries.clear();
    },
  };
}

/**
 * Reads one JSON file, or a caller-supplied "absent" value when the server says it is missing.
 *
 * The 404-means-absent decision is the one part of the read path that three of the stores share
 * word for word, so it is stated here rather than copied three times. It is exported separately
 * from the cache because it has nothing to do with caching: it is a rule about what a status
 * code means.
 *
 * `absent` is the value a 404 produces — `null` for a scan or a tape, `[]` for an index.
 * Passing it in keeps this helper from having to know which kind of file it is reading, and
 * keeps each store's decision visible at its own call site.
 *
 * A non-404 failure is thrown with the URL and the status, because "the server broke" and
 * "no measurement was taken" are different facts and a reader must not see the first as the
 * second. `what` names the file type in the shape error, so the message still says which
 * committed file is wrong.
 */
export async function fetchJsonOrAbsent<T>(
  url: string,
  absent: T,
  isShape: (value: unknown) => value is T,
  what: string,
): Promise<T> {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (response.status === 404) return absent;
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status}).`);

  const parsed: unknown = await response.json();
  if (!isShape(parsed)) throw new Error(`${url} is not a complete Ambang ${what}.`);
  return parsed;
}