import { describe, it, expect } from "vitest";

import {
  ageFigure,
  daysBetween,
  feeFigure,
  hourlyFigure,
  tvlFigure,
  volumeFigure,
} from "../../../app/src/pages/discover/figures.js";
import type { Figure } from "../../../app/src/pages/discover/figures.js";
import { dexLabel, mechanismWord, plannerHref, poolHref } from "../../../app/src/pages/discover/card-links.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

/**
 * The card's figures, and the sentence behind every absence.
 *
 * ## Why every absence is asserted, not just the happy path
 *
 * The product rule is that a missing value renders a dash with a reason and never a
 * zero. A test that only checked the formatted numbers would pass just as happily if a
 * missing TVL rendered `$0`, which is a claim that the pool has no liquidity — a
 * different and much worse statement than "nobody recorded it".
 */

function snapshot(overrides: {
  reserveInUsd?: string;
  poolCreatedAt?: string | null;
  fetchedAt?: string;
  dex?: string | null;
  feeTier?: Snapshot["pool"]["feeTier"];
  day?: Snapshot["series"]["day"];
  hour?: Snapshot["series"]["hour"];
}): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: "AAA",
      name: "SOL / USDC",
      dex: overrides.dex === undefined ? "raydium-clmm" : overrides.dex,
      type: "clmm",
      reserveInUsd: overrides.reserveInUsd ?? "5586527.3295",
      poolCreatedAt:
        overrides.poolCreatedAt === undefined ? "2026-05-01T00:00:00Z" : overrides.poolCreatedAt,
      feeTier: overrides.feeTier ?? null,
    },
    fetchedAt: overrides.fetchedAt ?? "2026-12-02T00:00:00Z",
    provenance: [],
    series: {
      day: overrides.day ?? [[1_777_507_200, 82.8, 84.3, 82.1, 82.8, 10_597_522.05]],
      ...(overrides.hour === undefined ? {} : { hour: overrides.hour }),
    },
    canonicalHash: "sha256:cf75",
  };
}

/** The reason a figure carries, or `null` when it rendered a value. */
function reasonOf(figure: Figure): string | null {
  return typeof figure === "string" ? null : figure.reason;
}

describe("TVL", () => {
  it("renders the reserve compactly", () => {
    expect(tvlFigure(snapshot({}))).toBe("$5.6 M");
  });

  it("renders a dash with a reason before the snapshot arrives", () => {
    expect(reasonOf(tvlFigure(null))).toBe("Snapshot not loaded yet.");
  });

  it("renders a dash rather than a zero when the reserve is not a number", () => {
    // `reserveInUsd` is a string straight from the API. A value the formatter cannot read
    // is an absence, not a pool with nothing in it.
    const figure = tvlFigure(snapshot({ reserveInUsd: "unavailable" }));

    expect(reasonOf(figure)).toContain("TVL is not available");
    expect(figure).not.toBe("$0");
  });
});

describe("volume", () => {
  it("renders the last stored day's volume", () => {
    const day: Snapshot["series"]["day"] = [
      [1_777_507_200, 1, 1, 1, 1, 1_000],
      [1_777_593_600, 1, 1, 1, 1, 10_597_522.05],
    ];

    expect(volumeFigure(snapshot({ day }))).toBe("$10.6 M");
  });

  it("renders a dash with a reason for an empty series", () => {
    expect(reasonOf(volumeFigure(snapshot({ day: [] })))).toBe("The snapshot has no candle.");
  });

  it("renders a dash before the snapshot arrives", () => {
    expect(reasonOf(volumeFigure(null))).toBe("Snapshot not loaded yet.");
  });
});

describe("pool age", () => {
  it("counts whole days between creation and the fetch", () => {
    expect(ageFigure(snapshot({}))).toBe("215 days");
  });

  it("renders a dash with a reason when the creation date was not recorded", () => {
    expect(reasonOf(ageFigure(snapshot({ poolCreatedAt: null })))).toBe(
      "Pool age is not available from the API.",
    );
  });

  it("renders a dash when the creation date cannot be parsed", () => {
    expect(reasonOf(ageFigure(snapshot({ poolCreatedAt: "not-a-date" })))).toContain(
      "cannot be read",
    );
  });

  it("never reports a negative age", () => {
    // A clock skew between the API's creation date and the fetch must not produce
    // "-3 days", which would read as a data error to a reader.
    expect(daysBetween("2026-12-02T00:00:00Z", "2026-12-01T00:00:00Z")).toBe(0);
  });
});

describe("daysBetween", () => {
  it("returns null for an unparseable input rather than NaN", () => {
    expect(daysBetween("nope", "2026-12-02T00:00:00Z")).toBeNull();
    expect(daysBetween("2026-12-02T00:00:00Z", "nope")).toBeNull();
  });

  it("counts a single day", () => {
    expect(daysBetween("2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z")).toBe(1);
  });
});

describe("the fee tier", () => {
  it("names the source in parentheses, so a typical tier is not read as this pool's", () => {
    const figure = feeFigure(snapshot({ feeTier: null }));

    expect(figure).toBe("0.25% (a typical tier for this venue)");
  });

  it("says a recorded tier came from the API", () => {
    expect(feeFigure(snapshot({ feeTier: { value: 0.0005, source: "api" } }))).toBe(
      "0.05% (from the API)",
    );
  });

  it("says a user's tier came from their input", () => {
    expect(feeFigure(snapshot({ feeTier: { value: 0.01, source: "user" } }))).toBe(
      "1.00% (from your input)",
    );
  });

  it("renders a dash with a reason for a venue with no recorded typical tier", () => {
    // PancakeSwap v3 publishes seventeen tiers, so no single one is typical. The honest
    // answer is a dash and an invitation to type the real one.
    const figure = feeFigure(snapshot({ feeTier: null, dex: "pancakeswap-v3-solana" }));

    expect(reasonOf(figure)).toContain("No fee tier from the API");
    expect(figure).not.toBe("0.00%");
  });

  it("renders a dash before the snapshot arrives", () => {
    expect(reasonOf(feeFigure(null))).toBe("Snapshot not loaded yet.");
  });
});

describe("the hourly series", () => {
  it("reports the row count when one was recorded", () => {
    const hour: Snapshot["series"]["hour"] = [
      [1, 1, 1, 1, 1, 1],
      [2, 1, 1, 1, 1, 1],
    ];

    expect(hourlyFigure(snapshot({ hour }))).toBe("2 rows");
  });

  it("renders a dash with a reason when the key is absent, not as an empty series", () => {
    // The schema makes `hour` optional, so its absence is "not recorded", which is a
    // different fact from "recorded and empty".
    expect(reasonOf(hourlyFigure(snapshot({})))).toContain("No hourly series was recorded");
  });

  it("renders a dash with a reason for an empty array", () => {
    expect(reasonOf(hourlyFigure(snapshot({ hour: [] })))).toContain("No hourly series");
  });
});

describe("the display words", () => {
  it("maps a recorded venue id to its product name", () => {
    expect(dexLabel("raydium-clmm")).toBe("Raydium CLMM");
    expect(dexLabel("pancakeswap-v3-solana")).toBe("PancakeSwap v3");
  });

  it("shows an unmapped venue rather than hiding it", () => {
    // A venue nobody has added to the table is still a recorded fact. Rendering nothing
    // would lose it; rendering the id is honest and obviously unmapped.
    expect(dexLabel("some-new-dex")).toBe("some-new-dex");
  });

  it("names a missing venue as unknown rather than as an empty string", () => {
    expect(dexLabel(null)).toBe("Unknown venue");
  });

  it("keeps 'no snapshot' and 'not recorded' apart for the mechanism", () => {
    // Two absences, two sentences: one is Ambang holding no file, the other is the
    // pool's own record being incomplete.
    expect(mechanismWord(null)).toBe("Mechanism unknown");
    expect(mechanismWord("unknown")).toBe("Mechanism not recorded");
    expect(mechanismWord("clmm")).toBe("Concentrated liquidity");
    expect(mechanismWord("cp")).toBe("Constant product");
  });
});

describe("the hrefs", () => {
  it("addresses a pool by its own page", () => {
    expect(poolHref("abc123")).toBe("#/pool/abc123");
  });

  it("sends a simulatable pool to the configurator with the pool in the query", () => {
    expect(plannerHref("abc123")).toBe("#/size?pool=abc123");
  });

  it("encodes an address rather than splicing it in raw", () => {
    expect(poolHref("a/b")).toBe("#/pool/a%2Fb");
    expect(plannerHref("a/b")).toBe("#/size?pool=a%2Fb");
  });
});
