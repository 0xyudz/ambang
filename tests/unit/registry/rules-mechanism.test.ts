import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import {
  LAYOUT_KEY,
  MECHANISM_ID,
  PROGRAM,
  buildFixture,
  capabilityOf,
  inputOf,
  mechanismOf,
  registryOf,
} from "./fixture.js";
import { ruleOf } from "./rule-helpers.js";

/**
 * R24–R32: the mechanism record, the capability record, and the snapshot's type.
 *
 * ## The distinction this file exists to preserve
 *
 * R25 validates `mechanism.family` against `MECHANISM_FAMILIES` —
 * `["clmm","cp","dlmm"]` — because that is the set of mechanisms a registry may
 * **identify**. R41 (in `rules-program.test.ts`) asks whether the engine has a
 * **model** for that family, against `ENGINE_MODELS = ["clmm","cp"]`.
 *
 * These are different questions and must not share a union. If R25 used
 * `ENGINE_MODELS`, a perfectly valid DLMM mechanism record would be refused as
 * `mechanism-record-malformed` — the record is not malformed, the engine simply
 * cannot calculate it. Phase 3.13 Stage A carried this forward as clarification O3;
 * §6.3 (R25) and §7.2 line 933 (R41) are the two contract clauses. The DLMM cases
 * live in `mechanism-families.test.ts`; this file asserts the rule boundaries.
 *
 * ## Why capability is separate from mechanism
 *
 * A mechanism record says what the pool *is*. A capability record says what the
 * engine can *do* about it. Splitting them is what lets a DLMM mechanism be
 * identified while the engine honestly reports it has no model — one fact
 * (`family: "dlmm"`) and a different fact (`modelAvailable: false`).
 *
 * ## Why `modelAvailable` must be a boolean and nothing else
 *
 * Phase 3.11 H4: the field was fail-open, so `"true"`, `1`, `null` and absent all
 * read as "supported". R30 accepts only `true` and `false`. `false` is a legitimate
 * answer (the engine has no model); everything else is
 * `unresolved/model-availability-not-boolean`, because a capability that cannot say
 * whether it is available has not answered the question.
 */
describe("R24 — the mechanism record exists", () => {
  it("refuses an entry naming an absent mechanism", () => {
    const fixture = buildFixture();
    delete registryOf(fixture).mechanisms[MECHANISM_ID];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R24");
  });

  it("refuses a mechanism record that is an array", () => {
    const fixture = buildFixture();
    registryOf(fixture).mechanisms[MECHANISM_ID] = [];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R24");
  });
});

describe("R25 — the mechanism family is in the wide union", () => {
  it("refuses an absent family", () => {
    const fixture = buildFixture();
    delete mechanismOf(fixture).family;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R25");
  });

  it("refuses family unknown, which is a pool type and not a family", () => {
    const fixture = buildFixture();
    mechanismOf(fixture).family = "unknown";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R25");
  });

  it("names the offending value, so the record can be fixed", () => {
    const fixture = buildFixture();
    mechanismOf(fixture).family = "banana";

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal.reason).toContain("family=banana");
  });

  it("accepts dlmm, which is a real family with no engine model", () => {
    // R25 is the wide union. A dlmm record is well formed here; the engine's
    // inability to calculate it is R41's finding, not a malformed record.
    const fixture = buildFixture();
    mechanismOf(fixture).family = "dlmm";
    capabilityOf(fixture).engineModel = null;

    expect(ruleOf(classify(inputOf(fixture, { snapshotType: "unknown" })))).not.toBe("R25");
  });
});

describe("R26 — the mechanism names the entry's layout", () => {
  it("refuses a mechanism claiming a layout it does not own", () => {
    const fixture = buildFixture();
    mechanismOf(fixture).layoutKey = `${PROGRAM}:1544:0000000000000000`;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R26");
  });

  it("refuses a mechanism with no layoutKey at all", () => {
    const fixture = buildFixture();
    delete mechanismOf(fixture).layoutKey;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R26");
  });

  it("accepts two mechanisms sharing one layout (M5)", () => {
    const fixture = buildFixture();
    registryOf(fixture).mechanisms["raydium:cpmm"] = {
      mechanismId: "raydium:cpmm",
      family: "cp",
      layoutKey: LAYOUT_KEY,
    };
    registryOf(fixture).capabilities["raydium:cpmm"] = {
      mechanismId: "raydium:cpmm",
      engineModel: "cp",
      modelAvailable: true,
    };

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});

describe("R27 — the capability record exists", () => {
  it("refuses an absent capability", () => {
    const fixture = buildFixture();
    delete registryOf(fixture).capabilities[MECHANISM_ID];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R27");
  });

  it("refuses a capability record that is an array", () => {
    const fixture = buildFixture();
    registryOf(fixture).capabilities[MECHANISM_ID] = [];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R27");
  });
});

describe("R28 — the capability names itself", () => {
  it("refuses a capability filed under another mechanism's key", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).mechanismId = "somebody:else";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R28");
  });

  it("refuses a capability with no mechanismId", () => {
    const fixture = buildFixture();
    delete capabilityOf(fixture).mechanismId;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R28");
  });
});

describe("R29 — the capability does not contradict the family", () => {
  it("refuses engineModel clmm against family dlmm", () => {
    const fixture = buildFixture();
    mechanismOf(fixture).family = "dlmm";
    capabilityOf(fixture).engineModel = "clmm";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R29");
  });

  it("refuses engineModel cp against family clmm", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).engineModel = "cp";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R29");
  });

  it("accepts a null engineModel, which asserts nothing", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).engineModel = null;

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });

  it("reports the contradiction rather than the missing availability flag", () => {
    // Order matters: a record saying `family: "dlmm", engineModel: "clmm"` is
    // reported as a contradiction (R29), because that is the more specific finding
    // and a reader who sees it knows the pair was written by hand and got wrong.
    const fixture = buildFixture();
    mechanismOf(fixture).family = "dlmm";
    capabilityOf(fixture).engineModel = "clmm";
    delete capabilityOf(fixture).modelAvailable;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R29");
  });
});

describe("R30 — modelAvailable is a boolean", () => {
  for (const value of [undefined, null, "true", "false", 1, 0, {}, []]) {
    it(`refuses modelAvailable ${JSON.stringify(value)}`, () => {
      const fixture = buildFixture();
      if (value === undefined) delete capabilityOf(fixture).modelAvailable;
      else capabilityOf(fixture).modelAvailable = value;

      expect(ruleOf(classify(inputOf(fixture)))).toBe("R30");
    });
  }

  it("accepts false, which is a real answer rather than a malformed one", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).modelAvailable = false;

    expect(classify(inputOf(fixture)).state).toBe("verified-unsupported");
  });

  it("accepts true", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).modelAvailable = true;

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});

describe("R31 — the snapshot's pool type is recorded", () => {
  for (const snapshotType of ["unknown", "banana", "", null, 42, undefined, "dlmm", "CLMM"]) {
    it(`refuses snapshot type ${JSON.stringify(snapshotType)}`, () => {
      const result = classify(inputOf(buildFixture(), { snapshotType }));

      expect(ruleOf(result)).toBe("R31");
    });
  }

  it("accepts clmm and cp, the only two PoolType members a snapshot can carry", () => {
    const clmm = buildFixture();
    expect(classify(inputOf(clmm, { snapshotType: "clmm" })).state).toBe("verified-supported");

    const cp = buildFixture();
    mechanismOf(cp).family = "cp";
    capabilityOf(cp).engineModel = "cp";
    expect(classify(inputOf(cp, { snapshotType: "cp" })).state).toBe("verified-supported");
  });
});

describe("R32 — the snapshot type equals the family", () => {
  it("refuses a cp snapshot for a clmm mechanism", () => {
    expect(ruleOf(classify(inputOf(buildFixture(), { snapshotType: "cp" })))).toBe("R32");
  });

  it("refuses a clmm snapshot for a cp mechanism", () => {
    const fixture = buildFixture();
    mechanismOf(fixture).family = "cp";
    capabilityOf(fixture).engineModel = "cp";

    expect(ruleOf(classify(inputOf(fixture, { snapshotType: "clmm" })))).toBe("R32");
  });
});
