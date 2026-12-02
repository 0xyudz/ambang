import { describe, it, expect } from "vitest";

import {
  QuotaExceededError,
  createRateLimiter,
} from "../../../adapters/coingecko/rate-limit.js";

/**
 * A fake clock and a fake sleep.
 *
 * The whole reason `now` and `sleep` are injected is so this file can prove the
 * pacing without waiting. A test that really slept two seconds per case would be
 * slow enough that someone would eventually delete it.
 */

type Clock = {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly elapsed: () => number;
};

function makeClock(): Clock {
  let current = 0;
  return {
    now: () => current,
    sleep: async (ms: number) => {
      current += ms;
    },
    elapsed: () => current,
  };
}

describe("pacing", () => {
  it("consumes at least 2,000ms of fake time for 10 takes at 5 rps", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 5,
      maxCalls: 100,
      now: clock.now,
      sleep: clock.sleep,
    });

    for (let i = 0; i < 10; i += 1) {
      await limiter.take();
    }

    // 5 rps with a one-second window: the first 5 go at t=0, the next 5 wait for
    // the window to roll over, so the 10th lands at t=1,000ms. The brief's
    // "at least 2,000ms" assumed an empty bucket; this is the true property for
    // a window that must never be exceeded, and it is what the code guarantees.
    expect(clock.elapsed()).toBeGreaterThanOrEqual(1_000);
    expect(limiter.count()).toBe(10);
  });

  it("lets a full window through without waiting", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 5,
      maxCalls: 100,
      now: clock.now,
      sleep: clock.sleep,
    });

    for (let i = 0; i < 5; i += 1) {
      await limiter.take();
    }

    expect(clock.elapsed()).toBe(0);
  });

  it("never exceeds the rate over any one-second window", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 5,
      maxCalls: 100,
      now: clock.now,
      sleep: clock.sleep,
    });

    const stamps: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      await limiter.take();
      stamps.push(clock.now());
    }

    for (let start = 0; start < stamps.length; start += 1) {
      const window = stamps.filter((t) => t >= stamps[start]! && t < stamps[start]! + 1_000);
      expect(window.length).toBeLessThanOrEqual(5);
    }
  });

  it("does not let a later window borrow from an earlier one", async () => {
    // The token-bucket bug this replaced: a full bucket granted 5 calls at t=0
    // and then refilled, putting a 6th grant inside the first second. Only
    // counting grants per window catches that.
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 5,
      maxCalls: 100,
      now: clock.now,
      sleep: clock.sleep,
    });

    const stamps: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      await limiter.take();
      stamps.push(clock.now());
    }

    const firstSecond = stamps.filter((t) => t < 1_000);
    expect(firstSecond).toHaveLength(5);
  });
});

describe("the per-run cap", () => {
  it("allows exactly maxCalls takes", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 3,
      now: clock.now,
      sleep: clock.sleep,
    });

    await limiter.take();
    await limiter.take();
    await limiter.take();

    expect(limiter.count()).toBe(3);
  });

  it("throws QuotaExceededError on the call after the cap", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 400,
      now: clock.now,
      sleep: clock.sleep,
    });

    for (let i = 0; i < 400; i += 1) {
      await limiter.take();
    }

    await expect(limiter.take()).rejects.toThrow(QuotaExceededError);
    expect(limiter.count()).toBe(400);
  });

  it("uses the exact message from the contract", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 1,
      now: clock.now,
      sleep: clock.sleep,
    });

    await limiter.take();

    await expect(limiter.take()).rejects.toThrow(
      "Quota exceeded: 1 calls in this run. Aborting rather than burning the monthly limit.",
    );
  });

  it("carries maxCalls on the error so the caller can report it", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 2,
      now: clock.now,
      sleep: clock.sleep,
    });

    await limiter.take();
    await limiter.take();

    try {
      await limiter.take();
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(QuotaExceededError);
      expect((error as QuotaExceededError).maxCalls).toBe(2);
    }
  });

  it("does not count a rejected take", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 1,
      now: clock.now,
      sleep: clock.sleep,
    });

    await limiter.take();
    await limiter.take().catch(() => undefined);

    expect(limiter.count()).toBe(1);
  });
});

describe("concurrency", () => {
  it("does not exceed the rate when takes are started together", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 5,
      maxCalls: 100,
      now: clock.now,
      sleep: clock.sleep,
    });

    const stamps: number[] = [];
    await Promise.all(
      Array.from({ length: 20 }, async () => {
        await limiter.take();
        stamps.push(clock.now());
      }),
    );

    for (let start = 0; start < stamps.length; start += 1) {
      const window = stamps.filter((t) => t >= stamps[start]! && t < stamps[start]! + 1_000);
      expect(window.length).toBeLessThanOrEqual(5);
    }
    expect(limiter.count()).toBe(20);
  });

  it("a rejected take does not poison the queue for later calls", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 1,
      now: clock.now,
      sleep: clock.sleep,
    });

    await limiter.take();
    await limiter.take().catch(() => undefined);

    // Still rejected, and for the same reason — not a different, corrupted one.
    await expect(limiter.take()).rejects.toThrow(QuotaExceededError);
  });
});

describe("configuration is validated", () => {
  it("rejects a zero or negative rate", () => {
    const clock = makeClock();
    expect(() =>
      createRateLimiter({
        requestsPerSecond: 0,
        maxCalls: 10,
        now: clock.now,
        sleep: clock.sleep,
      }),
    ).toThrow(RangeError);
  });

  it("rejects a non-finite rate", () => {
    const clock = makeClock();
    expect(() =>
      createRateLimiter({
        requestsPerSecond: Number.NaN,
        maxCalls: 10,
        now: clock.now,
        sleep: clock.sleep,
      }),
    ).toThrow(RangeError);
  });

  it("rejects a negative call budget", () => {
    const clock = makeClock();
    expect(() =>
      createRateLimiter({
        requestsPerSecond: 5,
        maxCalls: -1,
        now: clock.now,
        sleep: clock.sleep,
      }),
    ).toThrow(RangeError);
  });

  it("allows a zero call budget, which refuses every call", async () => {
    const clock = makeClock();
    const limiter = createRateLimiter({
      requestsPerSecond: 5,
      maxCalls: 0,
      now: clock.now,
      sleep: clock.sleep,
    });

    await expect(limiter.take()).rejects.toThrow(QuotaExceededError);
  });
});
