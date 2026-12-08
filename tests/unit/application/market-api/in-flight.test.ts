import { describe, it, expect } from "vitest";

import { createInFlight } from "../../../../application/market-api/in-flight.js";

/**
 * Coalescing, and the two ways it could be wrong.
 *
 * A coalescer that shared a *failure* would make a pool permanently unreadable
 * for the life of an instance; one that leaked an entry would grow without bound.
 * Both are asserted here, along with the property it exists for: two identical
 * concurrent reads produce one upstream call.
 */

describe("createInFlight", () => {
  it("runs one read for two concurrent callers with the same key", async () => {
    const inFlight = createInFlight();
    let calls = 0;
    const work = () => {
      calls += 1;
      return Promise.resolve("value");
    };

    const [first, second] = await Promise.all([
      inFlight.run("k", work),
      inFlight.run("k", work),
    ]);

    expect(calls).toBe(1);
    expect(first).toBe("value");
    expect(second).toBe("value");
  });

  it("runs separate reads for different keys", async () => {
    const inFlight = createInFlight();
    let calls = 0;
    const work = () => {
      calls += 1;
      return Promise.resolve("value");
    };

    await Promise.all([inFlight.run("a", work), inFlight.run("b", work)]);

    expect(calls).toBe(2);
  });

  it("does not remember a rejection, so a retry runs again", async () => {
    const inFlight = createInFlight();
    let calls = 0;
    const work = () => {
      calls += 1;
      return Promise.reject(new Error("upstream down"));
    };

    await expect(inFlight.run("k", work)).rejects.toThrow("upstream down");
    await expect(inFlight.run("k", work)).rejects.toThrow("upstream down");

    expect(calls).toBe(2);
    expect(inFlight.size()).toBe(0);
  });

  it("empties itself after a success", async () => {
    const inFlight = createInFlight();
    await inFlight.run("k", () => Promise.resolve(1));

    expect(inFlight.size()).toBe(0);
  });

  it("releases the key when the work throws synchronously", async () => {
    const inFlight = createInFlight();
    const work = () => {
      throw new Error("sync");
    };

    await expect(inFlight.run("k", work)).rejects.toThrow("sync");
    expect(inFlight.size()).toBe(0);
  });
});
