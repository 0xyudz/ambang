import { describe, expect, it } from "vitest";

import {
  RESERVE_CLAIM,
  readReserve,
  requireReserve,
} from "../../../core/engine/reserve.js";

/**
 * A pool's reserve, read honestly.
 *
 * ## The failure this replaces
 *
 * `parseReserve` folded every failure into `0`: missing, empty, unparseable,
 * negative, infinite. A zero then flows into `shareOfPool`, which returns exactly
 * `1` for an empty pool on the correct reasoning that the position would be the whole
 * pool. So a pool whose reserve could not be **read** was priced as a pool whose
 * reserve was **measured at zero**, and the fee came out at its maximum — the
 * loudest possible version of a missing number being presented as a good one.
 *
 * ## Why the engine's error must name the reserve
 *
 * The old `0` reached `estimateSlippage`, which refuses a zero reserve, so the
 * failure surfaced as "reserveInUsd must be in range" from the slippage module. That
 * sent a reader looking at the slippage arithmetic for a problem that was never
 * there. `requireReserve` names the pool and the reason.
 */

describe("readReserve", () => {
  it("reads a decimal string, which is how the API sends it", () => {
    expect(readReserve("5586527.3295")).toEqual({ kind: "measured", usd: 5586527.3295 });
  });

  it("reads a measured zero as a measurement, not as an absence", () => {
    // The API saying zero is a real, checkable claim about the pool. Folding it into
    // "unavailable" would hide a genuinely empty pool.
    expect(readReserve("0")).toEqual({ kind: "measured", usd: 0 });
  });

  it("tolerates surrounding whitespace, because a padded number is that number", () => {
    expect(readReserve("  1234.5  ")).toEqual({ kind: "measured", usd: 1234.5 });
  });

  it("refuses a missing field by name", () => {
    expect(readReserve(null)).toEqual({ kind: "unavailable", reason: "missing" });
    expect(readReserve(undefined)).toEqual({ kind: "unavailable", reason: "missing" });
    expect(readReserve("")).toEqual({ kind: "unavailable", reason: "missing" });
    expect(readReserve("   ")).toEqual({ kind: "unavailable", reason: "missing" });
  });

  it("refuses text that is not a number, rather than reading it as zero", () => {
    // `Number("")` is 0 and `Number("abc")` is NaN; neither is an amount.
    expect(readReserve("abc")).toEqual({ kind: "unavailable", reason: "unparseable" });
    expect(readReserve("-")).toEqual({ kind: "unavailable", reason: "unparseable" });
    expect(readReserve("Infinity")).toEqual({ kind: "unavailable", reason: "unparseable" });
    expect(readReserve("NaN")).toEqual({ kind: "unavailable", reason: "unparseable" });
  });

  it("refuses a negative reserve, which is not an amount", () => {
    expect(readReserve("-1")).toEqual({ kind: "unavailable", reason: "negative" });
  });

  it("keeps the three reasons distinct, because they are different facts", () => {
    // A missing field is an API gap; unparseable text is a mapper bug; a negative
    // reserve is a malformed response. Collapsing them would lose which one happened.
    const reasons = [readReserve(null), readReserve("abc"), readReserve("-1")].map((reading) =>
      reading.kind === "unavailable" ? reading.reason : "measured",
    );

    expect(new Set(reasons).size).toBe(3);
  });
});

describe("requireReserve", () => {
  it("returns the number when the reserve is usable", () => {
    expect(requireReserve("5586527.3295", "PoolA")).toBe(5586527.3295);
  });

  it("throws an error that names the pool", () => {
    // The message has to point at the pool, because the caller's next step is to
    // re-record the snapshot for that pool.
    expect(() => requireReserve(null, "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE")).toThrow(
      /Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE/,
    );
  });

  it("names the reserve, not slippage, so the reader looks in the right place", () => {
    // The old failure surfaced from `estimateSlippage` as "reserveInUsd must be in
    // range", which reads as a slippage problem. The word that must appear here is
    // the field that is actually missing.
    expect(() => requireReserve("", "PoolA")).toThrow(/reserve_in_usd/);
  });

  it("explains the consequence, so the refusal is checkable rather than arbitrary", () => {
    // A zero reserve would make the position own the whole pool and report the
    // maximum fee. Saying that is what makes the refusal a reason rather than a rule.
    expect(() => requireReserve(null, "PoolA")).toThrow(/owning the entire pool/);
  });

  it("names which of the three reasons applied", () => {
    expect(() => requireReserve(null, "PoolA")).toThrow(/\(missing\)/);
    expect(() => requireReserve("abc", "PoolA")).toThrow(/\(unparseable\)/);
    expect(() => requireReserve("-1", "PoolA")).toThrow(/\(negative\)/);
  });

  it("accepts a measured zero, because that is a real pool", () => {
    // The guard is about an unreadable field, not about a small pool. A zero-TVL pool
    // is a real thing and its share arithmetic is correct.
    expect(requireReserve("0", "PoolA")).toBe(0);
  });
});

describe("RESERVE_CLAIM", () => {
  it("has a sentence for every reason, and none of them is a number", () => {
    // The screen must explain the absence rather than print `0`. A claim containing a
    // figure would be inventing one.
    const claims = [RESERVE_CLAIM.missing, RESERVE_CLAIM.unparseable, RESERVE_CLAIM.negative];

    expect(claims).toHaveLength(3);
    for (const claim of claims) {
      expect(claim).not.toMatch(/\d/);
      expect(claim).toContain("unknown");
    }
  });
});
