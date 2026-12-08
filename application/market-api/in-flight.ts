/**
 * One upstream read at a time, per identical request.
 *
 * ## The amplification this prevents
 *
 * A cache answers a *later* request. It does nothing for two identical requests
 * that arrive while the first is still in flight: both miss, both call CoinGecko,
 * and the metered quota pays twice for one answer. On a serverless function that
 * is a realistic shape — a reader who clicks refresh twice, or a client that
 * retries on a slow network, produces exactly that pair.
 *
 * So a second caller for a key already being fetched joins the first caller's
 * promise instead of starting its own. Both receive the same value, and the
 * upstream saw one request.
 *
 * ## Why the entry is deleted on settle, not on success
 *
 * A failed read must not be remembered. If a rejection stayed in the map, every
 * later request for that key would receive the same stale failure and the pool
 * could never be retried — a cache of errors is the opposite of a cache. The
 * `finally` therefore runs for both outcomes, and the next caller starts fresh.
 *
 * ## Why the key is opaque
 *
 * As in `market-cache.ts`: this module never parses a key. The caller decides
 * what "the same request" means, which is the only place that knowledge belongs.
 */

export type InFlight = {
  /** Runs `work`, or joins an identical run already in progress. */
  readonly run: <T>(key: string, work: () => Promise<T>) => Promise<T>;
  /** How many reads are currently shared. Exposed so a test can assert cleanup. */
  readonly size: () => number;
};

export function createInFlight(): InFlight {
  const pending = new Map<string, Promise<unknown>>();

  return {
    run<T>(key: string, work: () => Promise<T>): Promise<T> {
      const joined = pending.get(key);
      if (joined !== undefined) return joined as Promise<T>;

      // `then(work, work)` rather than `work()`: a `work` that throws
      // synchronously would otherwise skip the bookkeeping below and leave the
      // key permanently occupied.
      const started = Promise.resolve()
        .then(work)
        .finally(() => {
          pending.delete(key);
        });

      pending.set(key, started);
      return started;
    },

    size: () => pending.size,
  };
}
