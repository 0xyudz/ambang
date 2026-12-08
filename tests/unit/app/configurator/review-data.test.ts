import { describe, it, expect } from "vitest";

import { reviewData } from "../../../../app/src/pages/configurator/review-data.js";
import { previewBounds } from "../../../../app/src/pages/configurator/bounds-preview.js";
import { widthContext } from "../../../../app/src/pages/configurator/width-context.js";
import type { SimulationParamsState } from "../../../../app/src/pages/configurator/useSimulationParams.js";
import type { FieldName } from "../../../../app/src/pages/configurator/param-fields.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The review data, and the one property that makes it trustworthy: it describes the same
 * window three times over.
 *
 * ## Why "the same window" is the assertion
 *
 * The provenance table, the observations and the bounds preview are three different
 * renderings of one configuration. If the observations used the typed lookback while the
 * bounds used a parsed one — or if one of them read the raw string and the other a
 * defaulted number — the screen would show a reader a share measured over one window and
 * bounds drawn on another, with nothing on screen to reveal the disagreement. So the test
 * compares this composition against the two functions it composes, called directly with
 * the values the form holds.
 *
 * ## Why nothing here is a formula
 *
 * `reviewData` must not compute a fee, an IL figure or a net outcome: the configure step
 * cannot promise a number the result card then contradicts. That is enforced by the module
 * having no arithmetic, and the tests below assert the *composition* rather than any
 * derived figure.
 */

function series(count: number, price = 100): readonly Candle[] {
  return Array.from({ length: count }, (_, index) => [
    1_777_507_200 + index * 86_400,
    price,
    price * 1.05,
    price * 0.95,
    price,
    1_000_000,
  ]) as unknown as Candle[];
}

function snapshot(count = 120): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: "POOL1",
      name: "SOL / USDC",
      dex: "raydium-clmm",
      type: "clmm",
      reserveInUsd: "5586527.3295",
      poolCreatedAt: "2026-05-01T00:00:00Z",
      feeTier: null,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: series(count) },
    canonicalHash: "sha256:cf75",
  };
}

function form(overrides: Partial<Record<FieldName, string>> = {}): SimulationParamsState {
  const raw: Record<FieldName, string> = {
    size: "1000",
    widthPct: "10",
    lookbackDays: "90",
    feeTier: "0.25",
    ...overrides,
  };

  return {
    fields: {
      size: { raw: raw.size, error: null },
      widthPct: { raw: raw.widthPct, error: null },
      lookbackDays: { raw: raw.lookbackDays, error: null },
      feeTier: { raw: raw.feeTier, error: null },
    },
    setField: () => undefined,
    includeCosts: true,
    setIncludeCosts: () => undefined,
    params: null,
    blocker: null,
    feeTierDraft: { value: 0.0025, source: "dex-default" },
  };
}

describe("reviewData: the four sections", () => {
  const review = reviewData(form(), snapshot());

  it("resolves provenance, assumptions, observations and bounds", () => {
    expect(review.provenance).toHaveLength(4);
    expect(review.assumptions).toHaveLength(3);
    expect(review.observations).toHaveLength(5);
    expect(review.bounds.ok).toBe(true);
  });

  it("describes the bounds the preview function computes for the same window", () => {
    const candles = snapshot().series.day;

    expect(review.bounds).toEqual(previewBounds(candles, 10, 90));
  });

  it("describes the in-range share the width note computes for the same window", () => {
    const candles = snapshot().series.day;
    const context = widthContext(candles, 10, 90);
    const share = review.observations.find((item) => item.id === "in-range");

    expect(share?.value).toBe(`${Math.round((context?.fractionInRange ?? 0) * 100)}% of 90 days`);
  });
});

describe("reviewData: one window, described three ways", () => {
  it("moves the observations and the bounds together when the lookback changes", () => {
    const candles = snapshot(200).series.day;
    const short = reviewData(form({ lookbackDays: "30" }), snapshot(200));
    const long = reviewData(form({ lookbackDays: "180" }), snapshot(200));

    const span = (review: typeof short) =>
      String(review.observations.find((item) => item.id === "span")?.value ?? "");

    expect(span(short)).not.toBe(span(long));
    expect(short.bounds).toEqual(previewBounds(candles, 10, 30));
    expect(long.bounds).toEqual(previewBounds(candles, 10, 180));
  });

  it("moves the share but not the window when the width changes", () => {
    const narrow = reviewData(form({ widthPct: "2" }), snapshot());
    const wide = reviewData(form({ widthPct: "40" }), snapshot());

    const span = (review: typeof narrow) =>
      String(review.observations.find((item) => item.id === "span")?.value ?? "");
    const share = (review: typeof narrow) =>
      String(review.observations.find((item) => item.id === "in-range")?.value ?? "");

    expect(span(narrow)).toBe(span(wide));
    expect(share(narrow)).not.toBe(share(wide));
  });

  it("refuses the bounds and the window together when the lookback is too long", () => {
    // The two must fail together: a screen that drew bounds for a window it also said it
    // could not fill would be answering about a window nobody asked for.
    const review = reviewData(form({ lookbackDays: "900" }), snapshot(120));

    expect(review.bounds.ok).toBe(false);
    expect(typeof review.observations.find((item) => item.id === "span")?.value).not.toBe("string");
  });

  it("treats an empty lookback field as an unfillable window, not as zero days", () => {
    const review = reviewData(form({ lookbackDays: "" }), snapshot(120));

    expect(review.bounds.ok).toBe(false);
    if (!review.bounds.ok) expect(review.bounds.reason).toContain("lookback");
  });

  it("treats an empty width field as an unusable width, not as a 0% range", () => {
    const review = reviewData(form({ widthPct: "" }), snapshot(120));

    expect(review.bounds.ok).toBe(false);
    if (!review.bounds.ok) expect(review.bounds.reason).toContain("half-width");
  });
});

describe("reviewData: a snapshot with no candles", () => {
  it("still returns four sections, each stating its own absence", () => {
    const review = reviewData(form(), snapshot(0));

    expect(review.provenance).toHaveLength(4);
    expect(review.assumptions).toHaveLength(3);
    expect(review.observations).toHaveLength(5);
    expect(review.bounds.ok).toBe(false);
  });

  it("says the snapshot has no candles rather than reporting a zero price", () => {
    const review = reviewData(form(), snapshot(0));

    if (review.bounds.ok) throw new Error("expected a refusal");
    expect(review.bounds.reason).toContain("no candles");
  });
});
