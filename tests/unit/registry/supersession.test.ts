import { describe, it, expect } from "vitest";

import { supersessionHead } from "../../../core/registry/supersession.js";

/**
 * The supersession walk, in isolation.
 *
 * ## What this file is and is not
 *
 * It tests `supersessionHead` as a function: every input shape, every refusal reason,
 * and the fact that a long chain terminates iteratively rather than by recursion. That
 * is worth testing on its own, because the walk's contract is richer than any one
 * caller exercises.
 *
 * **It is not proof that R11 is reachable through `classify`.** Reachability is a
 * property of the pipeline, and it is asserted in `rules-evidence.test.ts`, where the
 * cycle cases run through `classify` and check the emitted rule id. A helper test
 * passes whether or not anything calls the helper; that is precisely the Phase 3.10
 * mistake this walk exists to correct.
 *
 * ## Why the walk is iterative
 *
 * A recursive walk over a 500-link chain would overflow the stack on some engines, and
 * the failure would be a `RangeError` rather than a refusal — a crash where the
 * contract promises a value. `seen` bounds the walk and makes a cycle a returned
 * refusal rather than a hang.
 */
describe("the walk terminates at a live head", () => {
  it("returns the record itself when it is already a head", () => {
    expect(supersessionHead({ a: { supersededBy: null } }, "a")).toEqual({ ok: true, headId: "a", hops: 0 });
  });

  it("follows a chain to its head and counts the hops", () => {
    const evidence = {
      a: { supersededBy: "b" },
      b: { supersededBy: "c" },
      c: { supersededBy: null },
    };

    expect(supersessionHead(evidence, "a")).toEqual({ ok: true, headId: "c", hops: 2 });
  });
});

describe("the walk refuses a chain that does not terminate", () => {
  it("refuses a self-cycle", () => {
    expect(supersessionHead({ a: { supersededBy: "a" } }, "a")).toEqual({ ok: false, why: "cycle" });
  });

  it("refuses a two-record cycle", () => {
    const evidence = { a: { supersededBy: "b" }, b: { supersededBy: "a" } };

    expect(supersessionHead(evidence, "a")).toEqual({ ok: false, why: "cycle" });
  });

  it("refuses a three-record cycle reached from a non-head start", () => {
    const evidence = {
      a: { supersededBy: "b" },
      b: { supersededBy: "c" },
      c: { supersededBy: "b" },
    };

    expect(supersessionHead(evidence, "a")).toEqual({ ok: false, why: "cycle" });
  });

  it("refuses a chain pointing at an absent record", () => {
    expect(supersessionHead({ a: { supersededBy: "nowhere" } }, "a")).toEqual({
      ok: false,
      why: "record-absent",
    });
  });

  it("refuses a record whose supersededBy is neither null nor a string", () => {
    expect(supersessionHead({ a: { supersededBy: 42 } }, "a")).toEqual({
      ok: false,
      why: "supersededBy-malformed",
    });
  });
});

describe("the walk survives a malformed evidence section", () => {
  it("refuses a non-object evidence section", () => {
    expect(supersessionHead([], "a")).toEqual({ ok: false, why: "record-absent" });
    expect(supersessionHead(null, "a")).toEqual({ ok: false, why: "record-absent" });
  });

  it("refuses a non-string start id", () => {
    expect(supersessionHead({ a: { supersededBy: null } }, 42)).toEqual({
      ok: false,
      why: "record-absent",
    });
  });

  it("refuses a start id that names no record", () => {
    expect(supersessionHead({ a: { supersededBy: null } }, "b")).toEqual({
      ok: false,
      why: "record-absent",
    });
  });
});

describe("the walk is iterative", () => {
  it("terminates on a long chain rather than recursing", () => {
    // 500 hops would overflow the stack of a recursive walk on some engines, and the
    // failure would be a `RangeError` rather than a refusal — a crash where the
    // contract says there is a value.
    const evidence: Record<string, unknown> = {};
    for (let index = 0; index < 500; index += 1) {
      evidence[`e${index}`] = { supersededBy: `e${index + 1}` };
    }
    evidence.e500 = { supersededBy: null };

    expect(supersessionHead(evidence, "e0")).toEqual({ ok: true, headId: "e500", hops: 500 });
  });
});
