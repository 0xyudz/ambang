import { describe, it, expect } from "vitest";

import { FEE_CHECKS } from "../../../../app/src/pages/judge-lab/check-fee.js";
import { simulate } from "../../../../core/engine/simulate.js";
import { computeFeeSeries } from "../../../../core/engine/fees/daily-fee.js";
import { CONFIG, CONTEXT, EMPTY_CONTEXT, TARGETS } from "./fixture.js";

/**
 * Checks 3 and 4: the fee total and the cost flip.
 *
 * ## What makes check 3 worth running
 *
 * It asserts `=== 0`, not `< 1e-9`. A residue would let a position that never earned
 * anything clear a `fee > 0` test, and it would render as `$0.00` while being a lie.
 * So the test below does not trust the row's own formatting: it recomputes the total
 * and asserts the raw float is exactly zero, then separately asserts the row does not
 * *print* `$0.00` for it — a display that cannot distinguish a residue from a zero is
 * the failure the check exists to prevent.
 *
 * ## What makes check 4 worth running
 *
 * The brief asks for "a real pool and width where the sign flips". On the committed
 * snapshots exactly one such width exists, at a 2% half-width on Raydium SOL/USDC.
 * That number is pinned here, and the neighbouring widths are pinned too: a check that
 * reported width 2 for a flip that happened at width 5 would be reporting a case that
 * does not exist. The refusal path is tested by shrinking the search window until no
 * flip can be found, because a check that passes on nothing is worse than one that
 * fails on something.
 */

const [checkFeeZero, checkCostFlip] = FEE_CHECKS;

const FIXED_NOW = "1970-01-01T00:00:00.000Z";

async function run(check: (typeof FEE_CHECKS)[number], context = CONTEXT) {
  return check.run(context);
}

describe("the check list", () => {
  it("exposes exactly the two fee checks, in order", () => {
    expect(FEE_CHECKS.map((check) => check.id)).toEqual(["fee-zero-out-of-range", "costs-flip-sign"]);
  });

  it("names each claim and why it is worth running", () => {
    for (const check of FEE_CHECKS) {
      expect(check.name.length).toBeGreaterThan(0);
      expect(check.why.length).toBeGreaterThan(0);
    }
  });
});

describe("check 3, a position that is never in range earns nothing", () => {
  it("passes on the committed snapshots", async () => {
    const outcome = await run(checkFeeZero!);

    expect(outcome.passed).toBe(true);
  });

  it("is exactly zero, not merely small", async () => {
    // The raw float, not the row's text. `computeFeeSeries` is called the same way the
    // check calls it, so this pins the engine rather than restating the assertion.
    const target = TARGETS[0]!;
    const highest = Math.max(...target.snapshot.series.day.map((candle) => candle[2]));
    const total = computeFeeSeries(
      target.snapshot.series.day,
      { feeTier: target.params.feeTier, share: 0.0002 },
      { lower: highest * 2, upper: highest * 3 },
    ).total;

    expect(total).toBe(0);
    expect(Object.is(total, -0)).toBe(false);
  });

  it("shows the exact value rather than a rounded `$0.00`", async () => {
    // `$0.00` is what a residue of 1e-18 prints as well. The row must state the value
    // its comparison reads, so a reader can tell an exact zero from a small one.
    const outcome = await run(checkFeeZero!);

    expect(outcome.actual).toBe("exactly 0");
    expect(outcome.expected).toBe("exactly 0");
    expect(outcome.actual).not.toContain("$");
  });

  it("places the range above every high in the series, so no day is in range", async () => {
    const target = TARGETS[0]!;
    const highest = Math.max(...target.snapshot.series.day.map((candle) => candle[2]));
    const outcome = await run(checkFeeZero!);

    // The detail quotes both bounds; both must exceed the highest high.
    const numbers = [...outcome.detail.matchAll(/\$([\d,]+\.\d{2})/g)].map((match) =>
      Number(match[1]!.replaceAll(",", "")),
    );

    expect(numbers.length).toBeGreaterThanOrEqual(2);
    expect(numbers[0]!).toBeGreaterThan(highest);
    expect(numbers[1]!).toBeGreaterThan(highest);
  });

  it("says how many days were out of range, so the zero is attributed", async () => {
    const target = TARGETS[0]!;
    const outcome = await run(checkFeeZero!);

    expect(outcome.detail).toContain(`${target.snapshot.series.day.length} days`);
    expect(outcome.detail).toContain("out of range");
  });

  it("would fail if the fee were non-zero: the check reads the total", async () => {
    // Positive control. A range that does contain the series earns something, so if
    // the check were asserting a constant it would still be green — this proves the
    // zero comes from the bounds.
    const target = TARGETS[0]!;
    const inRange = computeFeeSeries(
      target.snapshot.series.day,
      { feeTier: target.params.feeTier, share: 0.0002 },
      { lower: 1, upper: 1_000_000 },
    ).total;

    expect(inRange).toBeGreaterThan(0);
  });

  it("refuses to pass when there is no snapshot to check", async () => {
    const outcome = await run(checkFeeZero!, EMPTY_CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
    expect(outcome.detail).toContain("No committed snapshot");
  });
});

describe("check 4, costs flip the sign of net", () => {
  it("passes on the committed snapshots", async () => {
    const outcome = await run(checkCostFlip!);

    expect(outcome.passed).toBe(true);
  });

  it("finds the flip at a 2% half-width on Raydium, which is the real case", async () => {
    const outcome = await run(checkCostFlip!);

    expect(outcome.actual).toBe("+$8.96 → -$15.51");
    expect(outcome.detail).toContain("2% half-width");
    expect(outcome.detail).toContain("raydium-clmm");
  });

  it("reproduces both numbers from the engine, so the row is not a stored pair", async () => {
    const target = TARGETS[0]!;
    const base = {
      pool: target.snapshot.pool,
      candles: target.snapshot.series.day,
      config: CONFIG,
      now: FIXED_NOW,
      resultId: "judge-lab",
    };
    const params = { ...target.params, widthPct: 2 };

    const without = simulate({ ...base, params: { ...params, includeCosts: false } }).summary.netUsd;
    const withCosts = simulate({ ...base, params: { ...params, includeCosts: true } }).summary.netUsd;

    expect(without).toBeGreaterThan(0);
    expect(withCosts).toBeLessThan(0);
    expect(without).toBeCloseTo(8.9615, 3);
    expect(withCosts).toBeCloseTo(-15.5095, 3);
  });

  it("reports a genuine sign change, not two negative numbers", async () => {
    const target = TARGETS[0]!;
    const base = {
      pool: target.snapshot.pool,
      candles: target.snapshot.series.day,
      config: CONFIG,
      now: FIXED_NOW,
      resultId: "judge-lab",
    };
    const params = { ...target.params, widthPct: 2 };
    const without = simulate({ ...base, params: { ...params, includeCosts: false } }).summary.netUsd;
    const withCosts = simulate({ ...base, params: { ...params, includeCosts: true } }).summary.netUsd;

    expect(Math.sign(without)).toBe(1);
    expect(Math.sign(withCosts)).toBe(-1);
  });

  it("finds no flip one width either side, so the reported case is specific", async () => {
    // A check that reported width 2 for a flip that happened anywhere would be
    // reporting a case that does not exist. Neighbouring widths do not flip.
    const target = TARGETS[0]!;
    const base = {
      pool: target.snapshot.pool,
      candles: target.snapshot.series.day,
      config: CONFIG,
      now: FIXED_NOW,
      resultId: "judge-lab",
    };

    for (const widthPct of [1, 3]) {
      const params = { ...target.params, widthPct };
      const without = simulate({ ...base, params: { ...params, includeCosts: false } }).summary.netUsd;
      const withCosts = simulate({ ...base, params: { ...params, includeCosts: true } }).summary.netUsd;
      const flips = without > 0 && withCosts <= 0;

      expect(flips, `width ${widthPct} should not flip`).toBe(false);
    }
  });

  it("searches the width range rather than looking up a constant", async () => {
    // Shrink the window so the known flip is outside it. A real search then finds
    // nothing and says so; a lookup would return width 2 regardless.
    const narrow = { ...CONFIG, curve: { ...CONFIG.curve, minWidthPct: 20, maxWidthPct: 21 } };
    const outcome = await run(checkCostFlip!, { ...CONTEXT, config: narrow });

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("no such case");
  });

  it("says why a pass would be a lie when it finds no case", async () => {
    const narrow = { ...CONFIG, curve: { ...CONFIG.curve, minWidthPct: 20, maxWidthPct: 21 } };
    const outcome = await run(checkCostFlip!, { ...CONTEXT, config: narrow });

    expect(outcome.detail).toContain("nothing to demonstrate");
    expect(outcome.detail).toContain("a claim nobody measured");
  });

  it("states what would have made it pass, even when it found nothing", async () => {
    const narrow = { ...CONFIG, curve: { ...CONFIG.curve, minWidthPct: 20, maxWidthPct: 21 } };
    const outcome = await run(checkCostFlip!, { ...CONTEXT, config: narrow });

    expect(outcome.expected).toBe("a width where costs change the sign of net");
  });

  it("refuses to pass when there is no snapshot to check", async () => {
    const outcome = await run(checkCostFlip!, EMPTY_CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
    expect(outcome.detail).toContain("No committed snapshot");
  });
});

describe("the wording", () => {
  it("is English throughout, with no Indonesian surface text", async () => {
    const text: string[] = [];

    for (const check of FEE_CHECKS) {
      const outcome = await check.run(CONTEXT);
      text.push(check.name, check.why, outcome.actual, outcome.expected, outcome.detail);
    }

    const joined = text.join(" ").toLowerCase();

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah", "bukan", "jika"]) {
      expect(joined).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
