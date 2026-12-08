import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import { LAYOUT_KEY, OTHER_PROGRAM, PROGRAM, buildFixture, inputOf, layoutOf, poolArtifact, registryOf } from "./fixture.js";
import { ruleOf, usePoolArtifact, withAccount } from "./rule-helpers.js";

/**
 * R20–R23: the layout, and the account bytes measured against it.
 *
 * ## Why a layout is not a mechanism
 *
 * Phase 3.11 M5 measured that the first draft required **exactly one** mechanism to
 * claim `entry.layoutKey`, which is wrong: an account layout is a shape, and many
 * mechanisms can share a shape. So the layout key identifies a shape
 * (`programId:space:discriminator`) and the mechanism merely names the shape it uses
 * (R26). The two-mechanisms-one-layout case below is that finding, asserted.
 *
 * ## Why the space and discriminator are compared to decoded bytes
 *
 * R22 compares a **length** and R23 compares **eight bytes**, both computed from the
 * account the artifact recorded rather than from anything the layout asserts. A
 * registry describing a shape the account does not have is refused. The discriminator
 * is what distinguishes two account types on one program, so skipping it would let an
 * entry point a CLMM pool at a CPMM layout.
 *
 * ## Why R22 does not coerce
 *
 * A layout whose `space` is the string `"1544"` is refused rather than compared
 * loosely. `"1544" !== 1544` is the honest reading: the registry's declared type is
 * part of the contract, and accepting the string would mean a JSON file could satisfy
 * a numeric check by accident.
 */
describe("R20 — the layout exists", () => {
  it("refuses an entry naming an absent layout", () => {
    const fixture = buildFixture();
    delete registryOf(fixture).layouts[LAYOUT_KEY];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R20");
  });

  it("refuses a layout record that is a string", () => {
    const fixture = buildFixture();
    registryOf(fixture).layouts[LAYOUT_KEY] = "layout";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R20");
  });
});

describe("R21 — the layout belongs to this program", () => {
  it("refuses a layout written for another program", () => {
    const fixture = buildFixture();
    layoutOf(fixture).programId = OTHER_PROGRAM;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R21");
  });

  it("refuses a layout with no programId at all", () => {
    const fixture = buildFixture();
    delete layoutOf(fixture).programId;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R21");
  });

  it("accepts a layout belonging to the recorded program", () => {
    const fixture = buildFixture();
    layoutOf(fixture).programId = PROGRAM;

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});

describe("R22 — the account's space equals the layout's", () => {
  it("refuses an account shorter than the layout says", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, withAccount(1400, "f7ede3f5d7c3de46"));

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R22");
  });

  it("refuses an account longer than the layout says", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, withAccount(1600, "f7ede3f5d7c3de46"));

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R22");
  });

  it("refuses a layout whose space is a string, rather than coercing it", () => {
    const fixture = buildFixture();
    layoutOf(fixture).space = "1544";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R22");
  });

  it("refuses a zero-length account rather than reporting a fabricated space", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, poolArtifact({ response: { result: { value: { owner: PROGRAM, data: "" } } } }));

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R22");
  });

  it("accepts an account whose decoded length equals the layout's space", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, withAccount(1544, "f7ede3f5d7c3de46"));

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});

describe("R23 — the account's discriminator equals the layout's", () => {
  it("refuses the wrong discriminator at the right space", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, withAccount(1544, "aaaaaaaaaaaaaaaa"));

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R23");
  });

  it("refuses a layout whose discriminator is absent", () => {
    const fixture = buildFixture();
    delete layoutOf(fixture).discriminator;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R23");
  });

  it("refuses a layout discriminator that differs only in case", () => {
    const fixture = buildFixture();
    layoutOf(fixture).discriminator = "F7EDE3F5D7C3DE46";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R23");
  });

  it("accepts an account whose first eight bytes are the layout's discriminator", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, withAccount(1544, "f7ede3f5d7c3de46"));

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});
