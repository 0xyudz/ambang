/**
 * A sliding-window rate limiter and a per-run call counter.
 *
 * Two separate limits, protecting against different failures:
 *
 *   - `requestsPerSecond` protects the *per-minute* limit. Coingecko counts
 *     every request against it, including 4xx and 5xx, so a retry storm is paid
 *     for whether or not it succeeds.
 *   - `maxCalls` protects the *monthly* quota. Only successful (200) requests
 *     deduct a credit, but a runaway loop of successful requests is how 500,000
 *     credits disappear unnoticed.
 *
 * ## Why a sliding window and not a token bucket
 *
 * The first version of this file was a token bucket that started full. It looked
 * correct and failed its own test: a full bucket allows 5 calls immediately, then
 * refills one every 200ms, which is 9 calls inside the first second at 5 rps. A
 * token bucket bounds the long-run average, not any particular one-second window.
 *
 * The contract is the stronger property — *never* more than `requestsPerSecond`
 * in any one-second window — so the implementation has to be a sliding window:
 * keep the timestamps of recent grants, and before granting, drop the ones older
 * than one second and wait if the window is still full.
 *
 * `now` and `sleep` are injected. That is what makes this testable: the tests
 * drive a fake clock and assert the pacing without ever sleeping.
 */

export class QuotaExceededError extends Error {
  readonly maxCalls: number;

  constructor(maxCalls: number) {
    super(
      `Quota exceeded: ${maxCalls} calls in this run. ` +
        "Aborting rather than burning the monthly limit.",
    );
    this.name = "QuotaExceededError";
    this.maxCalls = maxCalls;
  }
}

export type RateLimiter = {
  readonly take: () => Promise<void>;
  readonly count: () => number;
};

export type RateLimiterOptions = {
  readonly requestsPerSecond: number;
  readonly maxCalls: number;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
};

const WINDOW_MS = 1_000;

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  assertOptions(options);

  const capacity = Math.max(1, Math.floor(options.requestsPerSecond));
  /** Grant timestamps still inside the window, oldest first. */
  const recent: number[] = [];
  let consumed = 0;
  /** Serializes take() so concurrent callers cannot both see a free slot. */
  let queue: Promise<void> = Promise.resolve();

  function prune(current: number): void {
    const cutoff = current - WINDOW_MS;
    while (recent.length > 0 && recent[0]! <= cutoff) recent.shift();
  }

  async function acquire(): Promise<void> {
    // Checked before waiting: a caller over the budget should fail fast rather
    // than wait for a slot it will never be allowed to use.
    if (consumed >= options.maxCalls) {
      throw new QuotaExceededError(options.maxCalls);
    }

    prune(options.now());
    if (recent.length >= capacity) {
      // The oldest grant leaves the window at `recent[0] + WINDOW_MS`. Sleeping
      // exactly that long, then pruning again, is what makes the guarantee hold
      // for a real clock too, where a timer may fire marginally early.
      await options.sleep(recent[0]! + WINDOW_MS - options.now());
      prune(options.now());
    }

    recent.push(options.now());
    consumed += 1;
  }

  return {
    take(): Promise<void> {
      // Chain onto the previous take so the window bookkeeping is never
      // interleaved. `queue` swallows rejections, otherwise one failed take
      // would poison every later one.
      const next = queue.then(acquire, acquire);
      queue = next.catch(() => undefined);
      return next;
    },
    count(): number {
      return consumed;
    },
  };
}

function assertOptions(options: RateLimiterOptions): void {
  if (!Number.isFinite(options.requestsPerSecond) || options.requestsPerSecond <= 0) {
    throw new RangeError(
      `createRateLimiter: requestsPerSecond must be a positive finite number, got ${String(
        options.requestsPerSecond,
      )}.`,
    );
  }
  if (!Number.isFinite(options.maxCalls) || options.maxCalls < 0) {
    throw new RangeError(
      `createRateLimiter: maxCalls must be a non-negative finite number, got ${String(
        options.maxCalls,
      )}.`,
    );
  }
}
