import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import { AS_OF, ageLimitsOf, buildFixture, entryOf, evidenceOf, inputOf } from "./fixture.js";
import { ruleOf } from "./rule-helpers.js";

/**
 * R36–R40: the age limit, the expiry, and the refresh.
 *
 * ## Why R37 runs before R38
 *
 * A timestamp that cannot be parsed cannot be compared to a limit. Phase 3.11
 * measured that the first draft compared first and reported "stale", so a **corrupt**
 * record and an **old** record produced the same refusal — and a reader who sees
 * "stale" goes looking for fresher evidence when what they have is a broken file.
 * R37 gets its own id so the two are never confused, and the cases below show the
 * difference directly: `2026-02-30` is R37, `2020-01-01` is R38.
 *
 * `Date.parse("2026-02-30T00:00:00Z")` returns the instant for **March 2**. It does
 * not fail. `isStrictInstant` is what rejects it, by round-tripping the components
 * through `Date.UTC`.
 *
 * ## Why the age limit has no default
 *
 * Phase 3.12 §5.6 ratifies the **mechanism** — an age limit is required, keyed off
 * `evidence.kind` — and explicitly does not ratify the **number**. Any finite limit
 * is a policy choice, not a safety property: a pool account can be closed one second
 * after a valid observation. So an unset limit is R36 and refuses everything, which
 * is the contract working rather than a gap.
 *
 * ## Why the intervals are half-open
 *
 * Two implementers must not differ by one instant. Fresh iff
 * `asOf < observedAt + limit`; at the boundary the evidence is stale. Same for
 * expiry: `asOf < expiresAt`, and equality is expired. Both boundaries are asserted
 * exactly, because a boundary tested only on either side of is not specified at all.
 */
describe("R36 — the evidence kind has a configured age limit", () => {
  it("refuses an unset pool-selector limit", () => {
    const fixture = buildFixture();
    delete ageLimitsOf(fixture)["pool-selector"];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R36");
  });

  // `NaN` and `Infinity` are deliberately absent: a registry containing either
  // cannot be canonicalised, so R01 refuses it before R36 runs. That is correct
  // rather than a gap — no committed JSON registry can carry them, and the case is
  // covered under R01's "cannot be canonicalised".
  for (const limit of [null, 0, -1, 1.5, "30", {}, []]) {
    it(`refuses a limit of ${JSON.stringify(limit)} rather than defaulting`, () => {
      const fixture = buildFixture();
      ageLimitsOf(fixture)["pool-selector"] = limit;

      expect(ruleOf(classify(inputOf(fixture)))).toBe("R36");
    });
  }

  it("does not require a limit for program-deployment, which R35 governs instead", () => {
    const fixture = buildFixture();
    delete ageLimitsOf(fixture)["program-deployment"];

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});

describe("R37 — every parsed timestamp is a strict instant", () => {
  it("refuses an impossible calendar date", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).observedAt = "2026-02-30T00:00:00Z";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R37");
  });

  it("refuses a date that Date.parse would silently roll into March", () => {
    // The defect R37 exists for: `Date.parse` returns March 2 for this string, so
    // without the strict check the evidence would look *newer* than it is.
    const fixture = buildFixture();
    evidenceOf(fixture).observedAt = "2026-02-30T00:00:00Z";

    expect(Number.isNaN(Date.parse("not-a-date"))).toBe(true);
    expect(ruleOf(classify(inputOf(fixture)))).toBe("R37");
  });

  it("refuses a malformed expiry", () => {
    const fixture = buildFixture();
    entryOf(fixture).expiresAt = "2026-13-45T99:99:99Z";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R37");
  });

  it("refuses an observedAt that is not a string", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).observedAt = 1796083200;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R37");
  });

  it("distinguishes a corrupt timestamp (R37) from an old one (R38)", () => {
    const corrupt = buildFixture();
    evidenceOf(corrupt).observedAt = "2026-02-30T00:00:00Z";

    const old = buildFixture();
    evidenceOf(old).observedAt = "2020-01-01T00:00:00Z";

    expect(ruleOf(classify(inputOf(corrupt)))).toBe("R37");
    expect(ruleOf(classify(inputOf(old)))).toBe("R38");
  });
});

describe("R38 — the evidence is within its age limit", () => {
  it("refuses 2020 evidence", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).observedAt = "2020-01-01T00:00:00Z";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R38");
  });

  it("refuses evidence exactly at the limit (half-open)", () => {
    const fixture = buildFixture();
    // AS_OF is 2026-12-03; 30 days earlier is 2026-11-03.
    evidenceOf(fixture).observedAt = "2026-11-03T00:00:00Z";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R38");
  });

  it("accepts evidence one second inside the limit", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).observedAt = "2026-11-03T00:00:01Z";

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });

  it("is not made fresh by a null limit on another kind (C3b)", () => {
    // Phase 3.11 C3: the first draft read `entry.evidenceKind` and looked up its
    // limit, so pointing that field at a null-limit kind made 2020 evidence
    // permanently fresh. The field is deleted, and the limit comes from
    // `evidence.kind`, so a null limit on `program-deployment` cannot help.
    const fixture = buildFixture();
    evidenceOf(fixture).observedAt = "2020-01-01T00:00:00Z";
    ageLimitsOf(fixture)["program-deployment"] = null;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R38");
  });

  it("uses the limit from evidence.kind, not from any other field", () => {
    const fixture = buildFixture();
    ageLimitsOf(fixture)["pool-selector"] = 1;
    // 2026-12-01 observed, 2026-12-03 asOf: two days, so a one-day limit refuses.
    expect(ruleOf(classify(inputOf(fixture)))).toBe("R38");
  });
});

describe("R39 — the evidence is within its hard expiry", () => {
  it("refuses an expired entry", () => {
    const fixture = buildFixture();
    entryOf(fixture).expiresAt = "2026-11-01T00:00:00Z";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R39");
  });

  it("refuses an expiry exactly equal to asOf (half-open)", () => {
    const fixture = buildFixture();
    entryOf(fixture).expiresAt = AS_OF;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R39");
  });

  it("accepts an expiry one second after asOf", () => {
    const fixture = buildFixture();
    entryOf(fixture).expiresAt = "2026-12-03T00:00:01Z";

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });

  it("accepts a null expiry, which records no hard deadline", () => {
    const fixture = buildFixture();
    entryOf(fixture).expiresAt = null;

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});

describe("R40 — the last refresh did not fail", () => {
  it("refuses a recorded outage", () => {
    const fixture = buildFixture();
    entryOf(fixture).lastRefresh = { status: "retryable-unreachable" };

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R40");
  });

  it("refuses a malformed refresh record", () => {
    const fixture = buildFixture();
    entryOf(fixture).lastRefresh = "ok";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R40");
  });

  it("refuses a refresh record with no status, rather than reading absence as success", () => {
    const fixture = buildFixture();
    entryOf(fixture).lastRefresh = { at: "2026-12-02T00:00:00Z" };

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R40");
  });

  it("accepts a recorded success", () => {
    const fixture = buildFixture();
    entryOf(fixture).lastRefresh = { status: "ok", at: "2026-12-02T00:00:00Z" };

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });

  it("accepts a null lastRefresh, which records no attempt", () => {
    const fixture = buildFixture();
    entryOf(fixture).lastRefresh = null;

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});
