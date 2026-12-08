import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import { POOL, buildFixture, dropSection, entryOf, inputOf, registryOf, replaceSection } from "./fixture.js";
import { detailOf, ruleOf } from "./rule-helpers.js";

/**
 * R01–R07: the registry as a structure, the clock, and the pool entry.
 *
 * ## Why these seven rules are one file
 *
 * They are one module (`core/registry/rules-entry.ts`) because they answer one
 * question in seven steps: *is there a registry, and does it describe this pool?*
 * Nothing here has read an artifact yet, so every case below can be built by editing
 * the registry alone — no bytes, no digests, no decoding.
 *
 * ## Why every case starts from a coherent fixture
 *
 * A mutation test is only meaningful against a baseline that passes. If the baseline
 * already failed somewhere, "mutate X and expect R05" could pass because of a
 * pre-existing failure rather than because of the mutation. The baseline case below
 * asserts `verified-supported`; every other case changes exactly one thing.
 *
 * ## Why R03 is here and not with the freshness rules
 *
 * The contract numbers it R03 because it is about the clock, and it is implemented
 * in `rules-freshness.ts` — but it is exercised here, next to R02, because the two
 * are the only rules that read `asOf`. A reader asking "what happens when the clock
 * is wrong" finds both answers in one place.
 */
describe("the baseline", () => {
  it("is verified-supported, so every mutation below is attributable", () => {
    expect(classify(inputOf(buildFixture())).state).toBe("verified-supported");
  });

  it("is deterministic: the same input twice is the same answer", () => {
    const fixture = buildFixture();

    expect(classify(inputOf(fixture))).toEqual(classify(inputOf(fixture)));
  });
});

describe("R01 — the registry is structurally sound", () => {
  it("refuses a null registry", () => {
    expect(ruleOf(classify({ ...inputOf(buildFixture()), registry: null }))).toBe("R01");
  });

  it("refuses a registry that is an array", () => {
    expect(ruleOf(classify({ ...inputOf(buildFixture()), registry: [] }))).toBe("R01");
  });

  it("refuses a missing section", () => {
    const fixture = buildFixture();
    dropSection(fixture, "capabilities");

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R01");
  });

  it("refuses a section that is an array", () => {
    const fixture = buildFixture();
    replaceSection(fixture, "mechanisms", []);

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R01");
  });

  it("refuses a missing maxEvidenceAgeDays", () => {
    const fixture = buildFixture();
    dropSection(fixture, "maxEvidenceAgeDays");

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R01");
  });

  it("refuses a non-string network", () => {
    const fixture = buildFixture();
    registryOf(fixture).network = 42;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R01");
  });

  it("refuses a registry that cannot be canonicalised", () => {
    const fixture = buildFixture();
    registryOf(fixture).extra = new Date(0);

    const result = classify(inputOf(fixture));

    expect(ruleOf(result)).toBe("R01");
    expect(detailOf(result)).toContain("not-canonicalisable");
  });
});

describe("R02 — asOf is a strict instant", () => {
  for (const asOf of ["2026-12-03", "2026-12-03T00:00", "2026-12-03 00:00:00Z", "", "not-a-date", 42, null]) {
    it(`refuses asOf ${JSON.stringify(asOf)}`, () => {
      expect(ruleOf(classify({ ...inputOf(buildFixture()), asOf }))).toBe("R02");
    });
  }
});

describe("R03 — the clock is not behind the evidence", () => {
  it("refuses an asOf older than the newest evidence", () => {
    expect(ruleOf(classify(inputOf(buildFixture(), { asOf: "2026-10-01T00:00:00Z" })))).toBe("R03");
  });

  it("refuses an asOf one second before the evidence was observed", () => {
    expect(ruleOf(classify(inputOf(buildFixture(), { asOf: "2026-11-30T23:59:59Z" })))).toBe("R03");
  });

  it("accepts an asOf equal to the evidence timestamp", () => {
    expect(classify(inputOf(buildFixture(), { asOf: "2026-12-01T00:00:00Z" })).state).toBe(
      "verified-supported",
    );
  });

  it("compares against the program evidence too, not only the pool record", () => {
    // The program was observed 2026-11-01, the pool 2026-12-01. An asOf between them
    // is behind the pool record but ahead of the program one, so it must refuse on
    // the newer of the two.
    expect(ruleOf(classify(inputOf(buildFixture(), { asOf: "2026-11-15T00:00:00Z" })))).toBe("R03");
  });
});

describe("R04 — the pool entry exists", () => {
  it("refuses a pool with no entry", () => {
    const result = classify(inputOf(buildFixture(), { pool: "SomeOtherPool111111111111111111111111111111" }));

    expect(ruleOf(result)).toBe("R04");
  });

  it("refuses a non-string pool", () => {
    expect(ruleOf(classify({ ...inputOf(buildFixture()), pool: 42 }))).toBe("R04");
  });

  it("refuses an entry filed under the wrong network's key", () => {
    // The key is `<network>:<pool>`, so an entry for the same address on another
    // network is a different key and must not be found.
    const fixture = buildFixture();
    const pools = registryOf(fixture).pools;
    const entry = entryOf(fixture);
    delete pools[`solana:${POOL}`];
    pools[`devnet:${POOL}`] = entry;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R04");
  });
});

describe("R05 — the entry's network is the registry's", () => {
  it("refuses a contradicting network field", () => {
    const fixture = buildFixture();
    entryOf(fixture).network = "devnet";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R05");
  });
});

describe("R06 — the entry names this pool", () => {
  it("refuses an entry whose poolAddress differs", () => {
    const fixture = buildFixture();
    entryOf(fixture).poolAddress = "SomeOtherPool111111111111111111111111111111";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R06");
  });
});

describe("R07 — the entry carries only known keys", () => {
  it("refuses a reintroduced evidenceKind (C3)", () => {
    const fixture = buildFixture();
    entryOf(fixture).evidenceKind = "account-layout";

    const result = classify(inputOf(fixture));

    expect(ruleOf(result)).toBe("R07");
    expect(detailOf(result)).toContain("evidenceKind");
  });

  it("refuses a reintroduced observedAt (C4)", () => {
    const fixture = buildFixture();
    entryOf(fixture).observedAt = "2026-12-05T00:00:00Z";

    const result = classify(inputOf(fixture));

    expect(ruleOf(result)).toBe("R07");
    expect(detailOf(result)).toContain("observedAt");
  });

  it("refuses a typo key rather than ignoring it", () => {
    const fixture = buildFixture();
    entryOf(fixture).evidanceId = "ev-pool";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R07");
  });

  it("refuses an entry missing a required identifier", () => {
    const fixture = buildFixture();
    delete entryOf(fixture).mechanismId;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R07");
  });

  it("refuses an entry missing expiresAt, rather than reading absence as null", () => {
    const fixture = buildFixture();
    delete entryOf(fixture).expiresAt;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R07");
  });

  it("refuses an entry missing lastRefresh, rather than reading absence as no-refresh", () => {
    const fixture = buildFixture();
    delete entryOf(fixture).lastRefresh;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R07");
  });

  it("accepts a null expiresAt and a null lastRefresh, which are recorded answers", () => {
    const fixture = buildFixture();

    expect(entryOf(fixture).expiresAt).toBeNull();
    expect(entryOf(fixture).lastRefresh).toBeNull();
    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});
