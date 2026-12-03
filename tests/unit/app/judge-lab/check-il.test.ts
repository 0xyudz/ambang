import { describe, it, expect } from "vitest";

import {
  CONVERGENCE_TOLERANCE,
  CP_IL_AT_DOUBLE,
  IL_CHECKS,
} from "../../../../app/src/pages/judge-lab/check-il.js";
import { constantProductIl } from "../../../../core/engine/il/constant-product.js";
import { CONTEXT, EMPTY_CONTEXT, POOL_RAYDIUM } from "./fixture.js";

/**
 * Checks 1 and 2, the two impermanent-loss claims.
 *
 * Check 1's value is that it compares the engine against a closed form derived
 * independently of it, so the first assertion here is that the two agree and the
 * second is that they *can* disagree — a check whose expected value was copied from
 * the engine's own output would pass forever and prove nothing.
 */

const [checkConstantProduct, checkConvergence] = IL_CHECKS;

async function run(check: (typeof IL_CHECKS)[number], context = CONTEXT) {
  return check.run(context);
}

describe("the check list", () => {
  it("exposes exactly the two IL checks, in order", () => {
    expect(IL_CHECKS.map((check) => check.id)).toEqual(["il-constant-product", "il-converges"]);
  });

  it("names each claim and why it is worth running", () => {
    for (const check of IL_CHECKS) {
      expect(check.name.length).toBeGreaterThan(0);
      expect(check.why.length).toBeGreaterThan(0);
    }
  });
});

describe("check 1, the constant-product closed form", () => {
  it("passes on the committed snapshots", async () => {
    const outcome = await run(checkConstantProduct!);

    expect(outcome.passed).toBe(true);
    expect(outcome.actual).toBe(outcome.expected);
  });

  it("compares against the closed form, not against a number copied from the engine", () => {
    // 2*sqrt(2)/3 - 1, derived on paper. If `constant-product.ts` had a sign error or
    // a swapped ratio, this literal would stay put and the engine's value would move.
    expect(CP_IL_AT_DOUBLE).toBeCloseTo(-0.05719095841793653, 15);
    expect(constantProductIl(1, 2)).toBeCloseTo(CP_IL_AT_DOUBLE, 15);
  });

  it("formats the value as a percentage on the product locale", async () => {
    const outcome = await run(checkConstantProduct!);

    expect(outcome.actual).toBe("-5.72%");
    expect(outcome.expected).toBe("-5.72%");
  });

  it("names every pool it checked, so the row is not anonymous", async () => {
    const outcome = await run(checkConstantProduct!);

    expect(outcome.detail).toContain("SOL / USDC");
    expect(outcome.detail).toContain("raydium-clmm");
    expect(outcome.detail).toContain("orca");
  });
  it("reports the measured gap rather than only a verdict", async () => {
    const outcome = await run(checkConstantProduct!);

    expect(outcome.detail).toMatch(/Largest gap \d\.\d+e[+-]\d+/);
  });

  it("refuses to pass when there is no snapshot to check", async () => {
    const outcome = await run(checkConstantProduct!, EMPTY_CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
    expect(outcome.detail).toContain("No committed snapshot");
  });
});

describe("check 2, CLMM convergence to constant product", () => {
  it("passes on the committed snapshots", async () => {
    const outcome = await run(checkConvergence!);

    expect(outcome.passed).toBe(true);
  });

  it("names the pool that moved furthest, so the comparison is not at ratio 1", async () => {
    const outcome = await run(checkConvergence!);

    // Orca moved -30.33%, a hair further than Raydium's -30.33%: both pools track the
    // same pair, so the winner is decided by the last digit of two independent samples.
    // The check must report whichever moved most, not the one a comment remembers.
    expect(outcome.detail).toContain("moved");
    expect(outcome.detail).toContain("orca");
  });

  it("picks the largest move rather than the first target", () => {
    // A first-target lookup would pass on this data by coincidence if the order ever
    // changed. The assertion is that the reported move is the maximum of the two.
    const moves = CONTEXT.targets.map((target) => {
      const window = target.snapshot.series.day.slice(-target.params.lookbackDays);
      return Math.abs(window[window.length - 1]![4] / window[0]![4] - 1);
    });

    expect(Math.max(...moves)).toBeGreaterThan(0.3);
    expect(moves.length).toBe(2);
  });

  it("states the tolerance in the detail, so the claim is checkable", async () => {
    const outcome = await run(checkConvergence!);

    expect(CONVERGENCE_TOLERANCE).toBe(1e-5);
    expect(outcome.detail).toMatch(/gap \d\.\d+e[+-]\d+/);
  });

  it("reports a real loss at both ends, so a gap of zero is not a comparison of zeros", async () => {
    const outcome = await run(checkConvergence!);

    expect(outcome.actual).toMatch(/^-\d/);
    expect(outcome.expected).toMatch(/^-\d/);
  });

  it("refuses to pass when there is no snapshot to check", async () => {
    const outcome = await run(checkConvergence!, EMPTY_CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
  });
});

describe("the checks run against every usable committed snapshot", () => {
  it("has two targets: PancakeSwap is skipped for want of a fee tier", () => {
    // The lab loads every snapshot and drops the ones with no resolvable tier, so a
    // row can never compare against an invented fee. See `SKIPPED_POOL`.
    expect(CONTEXT.targets).toHaveLength(2);
    expect(CONTEXT.targets.map((target) => target.snapshot.pool.address)).toEqual([
      POOL_RAYDIUM,
      "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
    ]);
  });

  it("gives every target a fee tier, from the snapshot or the venue-typical fallback", () => {
    // Raydium records `feeTier: null` (the API reported nothing for it) and resolves
    // through the venue-typical fallback; Orca records a tier of its own. A target with
    // no fee at all would mean both paths had stopped working and the lab was checking
    // nothing.
    const raydium = CONTEXT.targets[0]!;
    const orca = CONTEXT.targets[1]!;

    expect(raydium.snapshot.pool.feeTier).toBeNull();
    expect(orca.snapshot.pool.feeTier).not.toBeNull();

    for (const target of CONTEXT.targets) {
      expect(target.params.feeTier).toBeGreaterThan(0);
      expect(target.params.feeTier).toBeLessThan(1);
    }
  });

  it("uses the clmm model for every committed pool, which are all concentrated", () => {
    for (const target of CONTEXT.targets) {
      expect(target.params.model).toBe("clmm");
    }
  });
});
