import { describe, it, expect } from "vitest";

import { gateRefusal, requireRun, RunRefused } from "../../../../core/engine/gate/require-run.js";
import type { Authorization, RunGate } from "../../../../core/types/authorization.js";

/**
 * The one line that stands between a gate and `simulate()`.
 *
 * ## Why this file exists at all
 *
 * Every other Stage C test asserts a behaviour *downstream* of this function: the
 * stability grid throws, the rolling run returns a sentence, the receipt row reports
 * cannot-run. Those tests would all still pass if `requireRun` returned a value for a
 * refused gate and something further down happened to reject it. So the contract of the
 * function itself is asserted here, in isolation, with nothing else in the way.
 *
 * ## Why the two functions are tested for *disagreement*
 *
 * `requireRun` throws and `gateRefusal` returns. Both must read the same gate the same
 * way, or a page that renders a refusal while the engine proceeds would be possible. The
 * cross-checks below assert that on both variants, so the pair cannot drift.
 */

const AUTHORIZATION: Authorization = {
  mechanismId: "raydium:poolstate-clmm",
  family: "clmm",
  registryVersion: "0.1.0",
  registryHash: `sha256:${"a".repeat(64)}`,
  classifiedAsOf: "2026-12-03T00:00:00.000Z",
};

const GRANTED: RunGate = { ok: true, authorization: AUTHORIZATION };
const REFUSED: RunGate = { ok: false, rule: "R01", reason: "registry-malformed" };

describe("requireRun", () => {
  it("returns the authorization an authorized gate carries", () => {
    expect(requireRun(GRANTED)).toEqual(AUTHORIZATION);
  });

  it("returns the same object, not a copy, so a receipt hashes what the gate held", () => {
    // A defensive copy would be harmless today and a trap later: a caller comparing
    // identity to detect a swapped authorization would silently stop working.
    expect(requireRun(GRANTED)).toBe(AUTHORIZATION);
  });

  it("throws RunRefused for a refused gate", () => {
    expect(() => requireRun(REFUSED)).toThrow(RunRefused);
  });

  it("carries the rule and the reason on the error, not just in the message", () => {
    // The fields are what a caller that catches the error can report; a message alone
    // would force every caller to parse a string.
    const error = catchRefusal(() => requireRun(REFUSED));

    expect(error.rule).toBe("R01");
    expect(error.message).toContain("registry-malformed");
    expect(error.message).toContain("R01");
  });

  it("names itself RunRefused, so a caught error is identifiable without instanceof", () => {
    // `instanceof` fails across a bundle boundary; the name does not.
    expect(catchRefusal(() => requireRun(REFUSED)).name).toBe("RunRefused");
  });

  it("is not a SimulationRefused, so the two boundaries stay distinguishable", () => {
    // `RunRefused` is a violated precondition inside `core/`; `SimulationRefused` is the
    // use case's own error, converted from a decision. A caller that handles one has not
    // handled the other, and catching them as each other would blur the two.
    expect(catchRefusal(() => requireRun(REFUSED)).name).not.toBe("SimulationRefused");
  });

  it("accepts any rule id, so a new rule needs no change here", () => {
    // The function is deliberately not a list of known rules: `classify` owns the table,
    // and a second copy here would go stale the first time a rule was reworded.
    const later: RunGate = { ok: false, rule: "R41", reason: "model-not-implemented" };

    expect(catchRefusal(() => requireRun(later)).rule).toBe("R41");
  });
});

describe("gateRefusal", () => {
  it("returns null for an authorized gate", () => {
    expect(gateRefusal(GRANTED)).toBeNull();
  });

  it("returns the rule and reason for a refused gate", () => {
    expect(gateRefusal(REFUSED)).toEqual({ rule: "R01", reason: "registry-malformed" });
  });

  it("does not throw, so a render path can ask without a try", () => {
    // This is the whole reason it exists beside `requireRun`: Stability's progress state
    // and Rolling's `{ ok: false, reason }` are values, and a throw on a render path
    // unmounts the page.
    expect(() => gateRefusal(REFUSED)).not.toThrow();
  });

  it("agrees with requireRun on both variants", () => {
    // The pair must read one gate one way. If `gateRefusal` said `null` while
    // `requireRun` threw, a page would render a green card over an engine call that had
    // refused.
    expect(gateRefusal(GRANTED)).toBeNull();
    expect(() => requireRun(GRANTED)).not.toThrow();

    expect(gateRefusal(REFUSED)).not.toBeNull();
    expect(() => requireRun(REFUSED)).toThrow(RunRefused);
  });
});

describe("the refused variant carries no authorization", () => {
  it("has no authorization field to read", () => {
    // The structural claim every surface relies on: a refused gate has nothing to hand
    // `buildIssuanceReceipt`, so no path through a refused gate can mint a receipt even
    // if a caller ignored the throw.
    expect(REFUSED).not.toHaveProperty("authorization");
  });

  it("still has no authorization after a JSON round trip", () => {
    // The gate crosses a hook boundary in the browser, so it is serialized by React
    // state. A field that appeared on the way would be a hole that no type could see.
    const round = JSON.parse(JSON.stringify(REFUSED)) as RunGate;

    expect(round.ok).toBe(false);
    expect(round).not.toHaveProperty("authorization");
  });
});

/** The error a call throws, so a test can assert on its fields. */
function catchRefusal(call: () => unknown): RunRefused {
  try {
    call();
  } catch (error) {
    if (error instanceof RunRefused) return error;
    throw error;
  }

  throw new Error("expected the call to throw");
}
