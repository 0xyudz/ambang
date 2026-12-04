import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import {
  assumptionLines,
  feeTierUsed,
  slippageUsed,
} from "../../../core/format/assumption-lines.js";
import type { AssumptionLineInput } from "../../../core/format/assumption-lines.js";
import { feeAssumption } from "../../../core/format/assumptions.js";
import { estimateSlippage } from "../../../core/engine/costs/slippage-estimate.js";
import type { AmbangConfig } from "../../../core/types/config.js";
import type { SimulateOutput } from "../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

/**
 * The assumption lines are the rule the brief states twice, so the interesting
 * question is not whether they render — it is whether the numbers in them are the
 * numbers the simulation used.
 *
 * Two of the seven fields are absent from `SimulateOutput`. These tests pin how
 * they are recovered: the fee from the params and the snapshot's provenance, the
 * slippage by calling the engine's own function. A copy of either rule would pass
 * a rendering test and fail here the moment the engine changed.
 *
 * The config is the **shipped** one rather than a stub, because the fee's
 * provenance depends on the venue-typical table it carries. A stub with no
 * `feeTier.dexDefaults` would leave the middle step of that chain untestable.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

function snapshot(overrides: Partial<Snapshot["pool"]> = {}): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
      name: "SOL / USDC",
      dex: "raydium-clmm",
      type: "clmm",
      reserveInUsd: "5586527.3295",
      poolCreatedAt: "2026-05-01T00:00:00Z",
      feeTier: { value: 0.0025, source: "dex-default" },
      ...overrides,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: [[1_777_507_200, 82.8, 84.3, 82.1, 82.8, 10_597_522.05]] },
    canonicalHash: "sha256:cf75",
  };
}

function output(overrides: Partial<SimulateOutput> = {}): SimulateOutput {
  return {
    engineVersion: "1.0.0",
    spot: 72.54,
    entryPrice: 104.12,
    spotVsEntryPct: -30.33,
    bounds: { lower: 93.71, upper: 114.53 },
    model: { model: "clmm", isConservative: false, reason: "ok" },
    series: [],
    summary: {
      sizeUsd: 1000,
      fee: {
        low: 260.09,
        mid: 520.14,
        high: 1040.08,
        tvlAssumed: { low: 11_173_054.66, mid: 5_586_527.33, high: 2_793_263.66 },
      },
      ilUsd: -162.75,
      ilPct: -0.16275,
      entryCost: 1.36,
      exitCost: 1.36,
      rebalanceCount: 3,
      rebalanceCost: 8.16,
      netUsd: 346.51,
      netPct: 0.3465,
      netVsHodlUsd: 490.74,
      timeInRange: 0.4981,
      breakEvenDay: 15,
      exitCount: 3,
      daysSimulated: 90,
      interval: "day",
      costsIncluded: true,
    },
    health: {
      total: 75.3,
      max: 100,
      band: "safe",
      isComplete: true,
      components: [],
    },
    ...overrides,
  };
}

function input(overrides: Partial<AssumptionLineInput> = {}): AssumptionLineInput {
  return {
    output: output(),
    params: {
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
      model: "clmm",
      includeCosts: true,
      gasUsd: 0.02,
      swappedFraction: 0.5,
      feeTier: 0.0025,
    },
    snapshot: snapshot(),
    config: CONFIG,
    ...overrides,
  };
}

describe("feeTierUsed", () => {
  it("uses the snapshot's provenance when the run used the recorded value", () => {
    // A measurement outranks a table, and the page has no memory of an edit — so
    // a value that matches the recorded one gets the recorded provenance.
    expect(feeTierUsed(input())).toEqual({ value: 0.0025, source: "dex-default" });
  });

  it("calls a value the snapshot did not record the user's", () => {
    const params = { ...input().params, feeTier: 0.003 };

    expect(feeTierUsed(input({ params }))).toEqual({ value: 0.003, source: "user" });
  });

  it("does not call a pre-filled tier the user's, because nobody typed it", () => {
    // The regression this pins: the configurator pre-fills 0.25% for a Raydium
    // pool from `feeTier.dexDefaults`, the snapshot records `null`, and the result
    // page reported that number as `from your input`. Nobody typed it — the app
    // did — and crediting the user with it is a provenance claim about the wrong
    // party.
    const snap = snapshot({ feeTier: null });

    expect(feeTierUsed(input({ snapshot: snap }))).toEqual({
      value: 0.0025,
      source: "dex-default",
    });
  });

  it("calls the tier the user's when the snapshot recorded none and the venue has no table entry", () => {
    // PancakeSwap v3 on Solana is the real case: the snapshot records `null` and
    // `config.feeTier.dexDefaults` has no entry, so the only possible source is
    // the person who typed it.
    const snap = snapshot({ feeTier: null, dex: "pancakeswap-v3-solana" });

    expect(feeTierUsed(input({ snapshot: snap }))).toEqual({ value: 0.0025, source: "user" });
  });

  it("keeps an API measurement's provenance when the value matches", () => {
    const snap = snapshot({ feeTier: { value: 0.0005, source: "api" } });
    const params = { ...input().params, feeTier: 0.0005 };

    expect(feeTierUsed(input({ snapshot: snap, params }))).toEqual({
      value: 0.0005,
      source: "api",
    });
  });

  it("does not trust a recorded provenance for a different value", () => {
    // The dangerous case: a snapshot says the API measured 0.05%, the run used
    // 0.30%. Reusing the snapshot's provenance would credit Coingecko with a
    // number Coingecko never reported.
    const snap = snapshot({ feeTier: { value: 0.0005, source: "api" } });
    const params = { ...input().params, feeTier: 0.003 };

    expect(feeTierUsed(input({ snapshot: snap, params })).source).toBe("user");
  });

  it("does not credit the venue for a tier the user typed over the pre-fill", () => {
    // The pre-fill is a starting point, not a commitment. A user who replaces it
    // with 1% has supplied that number, and the line must say so rather than
    // borrowing the venue's credibility for it.
    const snap = snapshot({ feeTier: null });
    const params = { ...input().params, feeTier: 0.01 };

    expect(feeTierUsed(input({ snapshot: snap, params }))).toEqual({ value: 0.01, source: "user" });
  });
});

describe("slippageUsed", () => {
  it("reproduces the engine's own estimate rather than a copy of the formula", () => {
    const lines = input();
    const expected = estimateSlippage({
      sizeUsd: 1000,
      reserveInUsd: 5_586_527.3295,
      coefficient: CONFIG.costs.slippageCoefficient,
      cap: CONFIG.costs.slippageCap,
    });

    expect(slippageUsed(lines)).toBe(expected);
  });

  it("returns null with a reason when the reserve is unusable", () => {
    // `parseReserve` returns 0 for an unparseable string, and `estimateSlippage`
    // refuses a zero reserve. Returning 0 here would print `slippage 0.00%` — a
    // confident claim about a pool whose depth nobody measured.
    const snap = snapshot({ reserveInUsd: "not-a-number" });

    expect(slippageUsed(input({ snapshot: snap }))).toBeNull();
    expect(assumptionLines(input({ snapshot: snap }))).toMatchObject({ ok: false });
  });

  it("returns null when the reserve is exactly zero", () => {
    expect(slippageUsed(input({ snapshot: snapshot({ reserveInUsd: "0" }) }))).toBeNull();
  });
});

describe("assumptionLines", () => {
  it("fills every field the assumption formatters need", () => {
    const lines = assumptionLines(input());

    expect(lines.ok).toBe(true);
    if (!lines.ok) return;

    expect(lines.input.feeBand).toEqual({ low: 260.09, mid: 520.14, high: 1040.08 });
    expect(lines.input.entryPrice).toBe(104.12);
    expect(lines.input.model).toBe("clmm");
    expect(lines.input.isConservative).toBe(false);
    expect(lines.input.entryCost).toBe(1.36);
    expect(lines.input.exitCost).toBe(1.36);
    expect(lines.input.rebalanceCount).toBe(3);
    expect(lines.input.costsIncluded).toBe(true);
  });

  it("carries the costsIncluded flag rather than assuming costs were included", () => {
    // `netUsd` changes meaning with this flag. The page must not decide it, and
    // the assumption line must not guess: the summary is the only thing that
    // knows whether the cost terms were folded in.
    const without = output();
    const lines = assumptionLines(
      input({ output: { ...without, summary: { ...without.summary, costsIncluded: false } } }),
    );

    expect(lines.ok).toBe(true);
    if (!lines.ok) return;
    expect(lines.input.costsIncluded).toBe(false);
  });

  it("passes the fee band, never the inverted TVL band", () => {
    // `summary.fee.tvlAssumed` is descending (low TVL earns more), so handing it
    // to a formatter that expects an ascending fee band throws. This asserts the
    // value the page actually builds, on the real numbers.
    const lines = assumptionLines(input());
    if (!lines.ok) return;

    expect(lines.input.feeBand.low).toBeLessThanOrEqual(lines.input.feeBand.mid);
    expect(lines.input.feeBand.mid).toBeLessThanOrEqual(lines.input.feeBand.high);
    expect(lines.input.feeBand).not.toEqual(output().summary.fee.tvlAssumed);
  });

  it("converts the slippage fraction to the percentage points the formatter expects", () => {
    // `netAssumption` calls `formatPctPoints`, which multiplies nothing. Handing
    // it a fraction would print `0.00%` and nobody would notice.
    const lines = assumptionLines(input());
    if (!lines.ok) return;

    expect(lines.input.slippagePct).toBeCloseTo(slippageUsed(input())! * 100, 12);
    expect(lines.input.slippagePct).toBeGreaterThan(0);
    expect(lines.input.slippagePct).toBeLessThan(1);
  });

  it("builds a fee line whose tier is the one the run used", () => {
    const params = { ...input().params, feeTier: 0.003 };
    const lines = assumptionLines(input({ params }));

    expect(lines.ok).toBe(true);
    if (!lines.ok) return;

    const line = feeAssumption(lines.input);
    expect(line).toContain("fee tier 0.30%");
    expect(line).toContain("from your input");
  });

  it("states the reason rather than throwing when the slippage cannot be reproduced", () => {
    const lines = assumptionLines(input({ snapshot: snapshot({ reserveInUsd: "" }) }));

    expect(lines.ok).toBe(false);
    if (lines.ok) return;
    expect(lines.reason).toContain("no usable reserve");
  });
});
