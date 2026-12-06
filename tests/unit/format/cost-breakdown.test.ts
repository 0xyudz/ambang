import { describe, it, expect } from "vitest";

import {
  costBreakdown,
  GAS_CLAIM,
  POOL_FEE_CLAIM,
  POOL_FEE_DISCLAIMER,
  POOL_FEE_LABEL,
  POOL_FEE_SOURCE,
  SLIPPAGE_CLAIM,
} from "../../../core/format/cost-breakdown.js";
import type { CostBreakdownInput, PoolTierReference } from "../../../core/format/cost-breakdown.js";
import { computeSwapCost } from "../../../core/engine/costs/swap-cost.js";

/**
 * The breakdown, checked as arithmetic rather than as text.
 *
 * The panel's whole claim is "these three rows add up to the figure above them".
 * A test that only asserted the strings would pass on a panel whose numbers were
 * wrong, so the load-bearing assertion here is that the components sum to the
 * engine's own `entryCost` — computed by calling `computeSwapCost`, the function
 * the engine actually uses, not by repeating its formula in the test.
 *
 * The wording assertions come second. They exist because the owner's
 * authorization names four framings the pool-fee term must never carry, and a
 * forbidden phrase is exactly the kind of thing that gets typed back in.
 */

const SIZE = 1000;
const CHARGED_RATE = 0.0025;
const FRACTION = 0.5;
const SLIPPAGE = 0.00008950103892980516;
const GAS = 0.02;

const VENUE_TYPICAL: PoolTierReference = { kind: "venue-typical", value: 0.0025 };
const MEASURED: PoolTierReference = { kind: "measured", value: 0.0025 };
const UNKNOWN: PoolTierReference = { kind: "unknown" };

/** The engine's own entry cost for these inputs, so the test cannot drift from it. */
function engineEntryCost(overrides: Partial<CostBreakdownInput> = {}): number {
  return computeSwapCost({
    sizeUsd: overrides.sizeUsd ?? SIZE,
    swapFee: overrides.chargedRate ?? CHARGED_RATE,
    slippagePct: overrides.slippagePct ?? SLIPPAGE,
    gasUsd: overrides.gasUsd ?? GAS,
    swappedFraction: overrides.swappedFraction ?? FRACTION,
  });
}

function baseInput(overrides: Partial<CostBreakdownInput> = {}): CostBreakdownInput {
  const merged = {
    sizeUsd: SIZE,
    swappedFraction: FRACTION,
    chargedRate: CHARGED_RATE,
    poolTier: VENUE_TYPICAL,
    slippagePct: SLIPPAGE,
    gasUsd: GAS,
    ...overrides,
  };

  return {
    ...merged,
    entryCostUsd: overrides.entryCostUsd ?? engineEntryCost(merged),
    exitCostUsd: overrides.exitCostUsd ?? engineEntryCost(merged),
  };
}

describe("the three components add up to the engine's entry cost", () => {
  it("sums to entryCost exactly, not approximately", () => {
    const breakdown = costBreakdown(baseInput());

    expect(breakdown.sums).toBe(true);
    expect(breakdown.totalUsd).toBe(engineEntryCost());
  });

  it("sums to entryCost across a range of inputs", () => {
    const cases: readonly Partial<CostBreakdownInput>[] = [
      { sizeUsd: 10 },
      { sizeUsd: 250_000 },
      { swappedFraction: 0 },
      { swappedFraction: 1 },
      { chargedRate: 0 },
      { slippagePct: 0 },
      { gasUsd: 0 },
      { slippagePct: 0.01 },
    ];

    for (const overrides of cases) {
      const breakdown = costBreakdown(baseInput(overrides));
      const sum = breakdown.components.reduce((total, part) => total + (part.amountUsd ?? 0), 0);

      expect(sum).toBeCloseTo(breakdown.totalUsd, 12);
      expect(breakdown.sums).toBe(true);
    }
  });

  it("carries both legs, because the card prints entry and exit together", () => {
    const breakdown = costBreakdown(baseInput());

    // The card's own wording is `including entry/exit cost`, which is two legs.
    // The panel breaks down one and states the other rather than leaving a reader
    // to wonder why $1.36 and $2.72 both appear.
    expect(breakdown.combinedUsd).toBeCloseTo(breakdown.totalUsd * 2, 12);
  });

  it("reports sums: false when a component is tampered with", () => {
    // The check has to be able to fail, or it is decoration. Feeding an entry cost
    // that the components cannot produce must be caught.
    const breakdown = costBreakdown(baseInput({ entryCostUsd: 999 }));

    expect(breakdown.sums).toBe(false);
  });
});

describe("the pool-fee term is charged at the configured rate, not the pool's tier", () => {
  /** The pool-fee row for these overrides, so each test reads as one assertion. */
  function poolFee(overrides: Partial<CostBreakdownInput> = {}) {
    return costBreakdown(baseInput(overrides)).components.find((part) => part.id === "pool-fee")!;
  }

  it("uses chargedRate, even when the pool's measured tier differs", () => {
    // This is the A24 defect, stated as a test so the panel cannot silently start
    // describing a run that did not happen. Charged 0.25%, measured tier 0.30%.
    const row = poolFee({ chargedRate: 0.0025, poolTier: { kind: "measured", value: 0.003 } });

    expect(row.amountUsd).toBeCloseTo(SIZE * 0.0025 * FRACTION, 12);
  });

  it("names both rates when a measured tier disagrees, and says it is not the pool's rate", () => {
    const row = poolFee({ chargedRate: 0.0025, poolTier: { kind: "measured", value: 0.003 } });

    expect(row.detail).toContain("0.25%");
    expect(row.detail).toContain("0.30%");
    expect(row.detail).toContain("measured by the API");
    expect(row.detail).toContain("not the pool's own rate");
  });

  it("may call a measured tier measured when it agrees", () => {
    const row = poolFee({ poolTier: MEASURED });

    expect(row.detail).toContain("measured by the API at 0.25%");
    expect(row.detail).toContain("matches the configured rate");
  });

  it("never calls a venue-typical tier the pool's tier", () => {
    // The sentence this replaces read "the same rate as the pool tier (0.25%, a
    // typical tier for this venue, not your pool's tier)" — asserting the pool's
    // tier and denying it in the same breath.
    const detail = poolFee({ poolTier: VENUE_TYPICAL }).detail;

    expect(detail).toContain("venue-typical reference");
    expect(detail).not.toContain("the pool tier");
    expect(detail).not.toMatch(/this pool's (fee )?tier is/);
    expect(detail).not.toMatch(/pool's measured tier/);
  });

  it("never calls a venue-typical tier measured", () => {
    // "measured" appears only inside the disclaimer's negation ("not a measured
    // deposit fee"), so the ban is on an affirmative claim, not on the word.
    const detail = poolFee({ poolTier: VENUE_TYPICAL }).detail;

    expect(detail).not.toMatch(/is measured/);
    expect(detail).not.toMatch(/measured (tier|at)/);
  });

  it("states the venue-typical value even when it differs from the charged rate", () => {
    const detail = poolFee({
      chargedRate: 0.0025,
      poolTier: { kind: "venue-typical", value: 0.003 },
    }).detail;

    expect(detail).toContain("0.30%");
    expect(detail).toContain("does not use");
    expect(detail).toContain("not verified for this pool");
    expect(detail).not.toMatch(/is measured/);
  });

  it("says the rate could not be checked when the tier is unknown", () => {
    const row = poolFee({ poolTier: UNKNOWN });

    expect(row.detail).toContain("fee tier is unknown");
    // A dash on a row that still has an amount would be the invented fallback the
    // product forbids; the amount is real, so only the comparison is missing.
    expect(row.amountUsd).not.toBeNull();
  });

  it("scales the pool-fee term by swappedFraction and slippage does not", () => {
    const none = costBreakdown(baseInput({ swappedFraction: 0 })).components;
    const all = costBreakdown(baseInput({ swappedFraction: 1 })).components;

    const feeOf = (parts: typeof none) => parts.find((part) => part.id === "pool-fee")!.amountUsd;
    const slipOf = (parts: typeof none) => parts.find((part) => part.id === "slippage")!.amountUsd;

    expect(feeOf(all)).toBeCloseTo(feeOf(none)! + SIZE * CHARGED_RATE, 12);
    expect(slipOf(all)).toBe(slipOf(none));
  });
});

describe("the charged rate is described as a configured assumption", () => {
  function detail(overrides: Partial<CostBreakdownInput> = {}): string {
    return costBreakdown(baseInput(overrides)).components.find((part) => part.id === "pool-fee")!
      .detail;
  }

  it("labels the row as a configured conversion cost, not a pool fee", () => {
    // The label is the first thing a reader sees, so it carries the same claim the
    // detail sentence does. "Pool fee" would assert the pool charged the amount.
    const row = costBreakdown(baseInput()).components.find((part) => part.id === "pool-fee")!;

    expect(row.label).toBe(POOL_FEE_LABEL);
    expect(POOL_FEE_LABEL).toBe("Configured conversion cost");
    expect(row.label).not.toMatch(/pool fee/i);
  });

  it("keeps the label stable across every provenance branch", () => {
    // A label that changed with the tier would be a second, silent provenance
    // signal; the tier belongs in the detail, where it is explained.
    for (const poolTier of [MEASURED, VENUE_TYPICAL, UNKNOWN]) {
      const row = costBreakdown(baseInput({ poolTier })).components.find(
        (part) => part.id === "pool-fee",
      )!;
      expect(row.label).toBe(POOL_FEE_LABEL);
    }
  });

  it("opens with the authorized sentence", () => {
    expect(detail().startsWith(POOL_FEE_CLAIM)).toBe(true);
    expect(POOL_FEE_CLAIM).toBe("Configured conversion-rate assumption.");
  });

  it("says the percentage is a model input, not something read from the pool", () => {
    expect(detail()).toContain(POOL_FEE_SOURCE);
    expect(detail()).toContain("not read from this pool");
  });

  it("says the rate is applied to the configured conversion fraction and position size", () => {
    const text = detail();

    expect(text).toContain("0.25%");
    expect(text).toContain("50.00%");
    expect(text).toContain("$1,000.00");
    expect(text).toContain("conversion fraction");
    expect(text).toContain("position size");
  });

  it("carries the disclaimer in every provenance branch", () => {
    for (const poolTier of [MEASURED, VENUE_TYPICAL, UNKNOWN]) {
      expect(detail({ poolTier })).toContain(POOL_FEE_DISCLAIMER);
    }
  });

  it("denies the three framings the authorization forbids", () => {
    const text = detail();

    expect(text).toContain("not a measured deposit fee");
    expect(text).toContain("withdrawal fee");
    expect(text).toContain("swap execution cost");
  });

  it("never uses the phrase that implied a verified pool-specific rate", () => {
    for (const poolTier of [MEASURED, VENUE_TYPICAL, UNKNOWN]) {
      expect(detail({ poolTier })).not.toContain("at the pool's rate");
    }
  });

  it("never calls the row a pool fee in its own label or opening clause", () => {
    // The detail may discuss the pool's fee tier — that is the comparison it exists
    // to make. What it may not do is name the row after one. The label is checked
    // above; this pins the opening clause so a later edit cannot reintroduce the
    // framing through the sentence instead.
    const text = detail();

    expect(text.startsWith("Configured conversion-rate assumption.")).toBe(true);
    expect(text).not.toMatch(/^Pool fee/);
    expect(text).not.toMatch(/the pool fee (is|was) charged/i);
  });
});

describe("the two configuration keys move independently", () => {
  function row(overrides: Partial<CostBreakdownInput> = {}) {
    return costBreakdown(baseInput(overrides)).components.find((part) => part.id === "pool-fee")!;
  }

  it("changing the venue reference does not change the displayed charged rate", () => {
    // `config.feeTier.dexDefaults` is the reference; `config.costs.swapFee` is the
    // rate charged. On the fixture both are 0.0025, so a reader will assume one was
    // derived from the other. This test is the proof that they are not.
    const same = row({ poolTier: { kind: "venue-typical", value: 0.0025 } });
    const other = row({ poolTier: { kind: "venue-typical", value: 0.003 } });

    expect(other.amountUsd).toBe(same.amountUsd);
    // The leading clause — the rate and the arithmetic applied to it — is identical.
    expect(other.detail.split(" \u00b7 ")[1]).toBe(same.detail.split(" \u00b7 ")[1]);
  });

  it("changing the charged rate does not change the venue reference", () => {
    const reference = { kind: "venue-typical", value: 0.0025 } as const;
    const low = row({ chargedRate: 0.001, poolTier: reference });
    const high = row({ chargedRate: 0.004, poolTier: reference });

    // Both rows name the same venue-typical value, and neither claims it is the
    // rate the term used.
    expect(low.detail).toContain("0.25%");
    expect(high.detail).toContain("0.25%");
    expect(low.amountUsd).not.toBe(high.amountUsd);
    expect(low.detail).toContain("does not use");
    expect(high.detail).toContain("does not use");
  });

  it("keeps the charged amount tied to chargedRate, not to the reference", () => {
    // The arithmetic assertion behind the wording: the amount is the engine's
    // `computeSwapCost` term, which knows nothing about the venue table.
    const charged = 0.004;
    const rowWithReference = row({ chargedRate: charged, poolTier: VENUE_TYPICAL });

    expect(rowWithReference.amountUsd).toBeCloseTo(SIZE * charged * FRACTION, 12);
    expect(rowWithReference.detail).toContain("0.40%");
  });
});

describe("a component that cannot be established renders a dash with a reason", () => {
  it("gives slippage a null amount and a non-null reason when the reserve is unusable", () => {
    const slippage = costBreakdown(baseInput({ slippagePct: null })).components.find(
      (part) => part.id === "slippage",
    )!;

    expect(slippage.amountUsd).toBeNull();
    expect(slippage.missingReason).not.toBeNull();
    expect(slippage.missingReason!.length).toBeGreaterThan(0);
  });

  it("never renders a missing term as zero", () => {
    const slippage = costBreakdown(baseInput({ slippagePct: null })).components.find(
      (part) => part.id === "slippage",
    )!;

    // `0` is a real amount and would read as "no price impact", the opposite claim.
    expect(slippage.amountUsd).not.toBe(0);
  });

  it("gives every component a non-empty claim, including the missing one", () => {
    for (const part of costBreakdown(baseInput({ slippagePct: null })).components) {
      expect(part.detail.trim().length).toBeGreaterThan(0);
    }
  });

  it("pairs every amount with its reason, one or the other", () => {
    for (const part of costBreakdown(baseInput({ slippagePct: null })).components) {
      const hasAmount = part.amountUsd !== null;
      const hasReason = part.missingReason !== null;
      expect(hasAmount).toBe(!hasReason);
    }
  });
});

describe("the pool-fee wording is the one the owner authorized", () => {
  /**
   * The disclaimer deliberately contains the forbidden nouns inside a negation
   * ("not a measured deposit fee"). A ban on the bare phrase would therefore fail
   * on the very sentence that keeps the product honest, so the negated clause is
   * removed first and the ban applies only to an *affirmative* use.
   */
  function withoutNegations(text: string): string {
    return text.replace(POOL_FEE_DISCLAIMER, "");
  }

  it("carries the required sentence", () => {
    expect(POOL_FEE_CLAIM).toBe("Configured conversion-rate assumption.");
  });

  it("never affirmatively calls it a deposit fee, a withdrawal fee, or a measured cost", () => {
    const forbidden = [
      /deposit fee/i,
      /withdrawal fee/i,
      /actual swap execution cost/i,
      /measured pool fee/i,
    ];

    const details = costBreakdown(baseInput())
      .components.map((part) => withoutNegations(part.detail));

    for (const phrase of forbidden) {
      for (const detail of details) {
        expect(detail).not.toMatch(phrase);
      }
    }
  });

  it("appears in the pool-fee row itself, not only in a constant", () => {
    const poolFee = costBreakdown(baseInput()).components.find((part) => part.id === "pool-fee")!;

    expect(poolFee.detail).toContain(POOL_FEE_CLAIM);
  });

  it("describes slippage as an estimate and gas as configured", () => {
    const parts = costBreakdown(baseInput()).components;
    const slippage = parts.find((part) => part.id === "slippage")!;
    const gas = parts.find((part) => part.id === "gas")!;

    expect(slippage.detail).toContain(SLIPPAGE_CLAIM);
    expect(slippage.detail).toContain("not a quote");
    expect(gas.detail).toContain(GAS_CLAIM);
    // The claim is "configured constant, **not** a measured network cost". Asserting
    // the absence of the phrase would fail on the negation that makes it honest, so
    // the required negation is asserted instead.
    expect(gas.detail).toContain("not a measured network cost");
  });
});
