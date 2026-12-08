import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { rollingRun } from "../../../../app/src/pages/rolling-entry/rolling-run.js";
import { parseConfig } from "../../../../config/parse-config.js";
import { authorizedGate, refusedGate } from "../../registry/gate.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * One rolling run, from a snapshot to a distribution, as a value.
 *
 * The screen's whole claim is that the numbers it shows came from the engine over
 * the committed snapshot rather than from a component. So the run is asserted
 * against the measured Raydium figures, and the refusal is asserted as a returned
 * value rather than a thrown error — because a throw on a render path unmounts the
 * page, and the honest answer to a short snapshot is a sentence.
 *
 * ## Why the run is gated
 *
 * `computeOutcomes` calls `requireRun` before it resolves a single entry date, and
 * `rollingRun` reads the gate first so the refusal is a sentence rather than a throw.
 * The gate here comes from `authorizedGate()`, which computes it through the real
 * `gateRun` over the synthetic registry in `tests/unit/registry/fixture.ts`. It is not
 * a hand-written authorization and not a claim about the committed pool: `data/registry/`
 * remains absent and every committed pool is still `unresolved` in production. The
 * refused path has its own block at the end.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

const SNAPSHOT = JSON.parse(readFileSync(`data/snapshots/${RAYDIUM}/2026-12-02.json`, "utf8"));

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: CONFIG.costs.gasUsd,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

const GATE = authorizedGate({ params: PARAMS });

function run(candles: readonly Candle[], params: SimParams = PARAMS, gate: RunGate = GATE) {
  return rollingRun({ pool: SNAPSHOT.pool, candles, params, config: CONFIG, gate });
}

describe("rollingRun on the committed Raydium snapshot", () => {
  const result = run(SNAPSHOT.series.day);

  it("runs, rather than refusing a snapshot this deep", () => {
    expect(result.ok).toBe(true);
  });

  it("measures every entry date the horizon allows, with no failures", () => {
    if (!result.ok) throw new Error(result.reason);
    expect(result.outcomes).toHaveLength(187);
    expect(result.failures).toHaveLength(0);
    expect(result.distribution.count).toBe(187);
    expect(result.distribution.failures).toBe(0);
  });

  it("reports the measured distribution, not an estimate of it", () => {
    if (!result.ok) throw new Error(result.reason);
    const { distribution } = result;

    // The raw values, not the rounded ones the screen prints: `70.31` is
    // `formatUsdSigned`'s output, and asserting it here would let a change of a
    // hundredth slip through.
    expect(distribution.winRate).toBeCloseTo(0.6631016042780749, 12);
    expect(distribution.median).toBeCloseTo(70.3075612011143, 9);
    expect(distribution.p5).toBeCloseTo(-83.29694015579429, 9);
    expect(distribution.p95).toBeCloseTo(239.81685022208484, 9);
    expect(distribution.worst).toBeCloseTo(-146.3936896043953, 9);
  });

  it("uses the configured horizon rather than a hardcoded one", () => {
    if (!result.ok) throw new Error(result.reason);
    expect(result.horizonDays).toBe(CONFIG.rolling.horizonDays);
  });

  it("is deterministic: the clock and the id do not reach a number", () => {
    // `now` and `resultId` are fixed constants inside `rollingRun`, because `core/`
    // may not read a clock and a distribution that changed with the clock could not
    // be re-derived by a judge.
    const again = run(SNAPSHOT.series.day);

    if (!result.ok || !again.ok) throw new Error("expected both runs to succeed");
    expect(again.distribution).toEqual(result.distribution);
    expect(again.outcomes).toEqual(result.outcomes);
  });

  it("scales the dollar figures with the position size, but not exactly", () => {
    // Slippage is proportional to size and gas is not, so doubling the position
    // almost doubles the net: $70.31 becomes $139.63, not $140.62. A test that
    // demanded an exact doubling would be asserting a model this product does not
    // use — and the fixed gas cost is the reason a small position can lose money on
    // the same range a large one makes money on.
    const doubled = run(SNAPSHOT.series.day, { ...PARAMS, size: 2000 });

    if (!result.ok || !doubled.ok) throw new Error("expected both runs to succeed");
    const single = result.distribution.median ?? 0;
    const double = doubled.distribution.median ?? 0;

    expect(double).toBeGreaterThan(single * 1.9);
    expect(double).toBeLessThan(single * 2);
  });

  it("lets the fixed gas cost shift the win rate when the size changes", () => {
    // The honest consequence of the previous test: a different size is a different
    // distribution, not a scaled copy of one. The screen must not present it as a
    // unit change.
    const doubled = run(SNAPSHOT.series.day, { ...PARAMS, size: 2000 });

    if (!result.ok || !doubled.ok) throw new Error("expected both runs to succeed");
    expect(doubled.distribution.winRate).not.toBe(result.distribution.winRate);
  });
});

describe("rollingRun refusals", () => {
  it("returns a reason instead of throwing when the snapshot is too short", () => {
    // A throw here would unmount the page and show a blank screen.
    const short = SNAPSHOT.series.day.slice(0, 20);
    const result = run(short);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected a refusal");
    expect(result.reason).toContain("20 days");
    expect(result.reason).toContain(`${CONFIG.rolling.horizonDays} days`);
  });

  it("names the horizon and the floor in the refusal", () => {
    // 32 candles with a 30-day horizon leaves 3 windows, which is the branch that
    // names all four numbers. 20 candles falls into the zero-entry branch instead.
    const result = run(SNAPSHOT.series.day.slice(0, 32));

    if (result.ok) throw new Error("expected a refusal");
    expect(result.reason).toContain(`${CONFIG.rolling.horizonDays}-day horizon`);
    expect(result.reason).toContain(`at least ${CONFIG.rolling.minEntryDates}`);
    expect(result.reason).toContain("3 entry dates");
  });

  it("refuses a snapshot shorter than the horizon itself, without a negative count", () => {
    const result = run(SNAPSHOT.series.day.slice(0, 5));

    if (result.ok) throw new Error("expected a refusal");
    expect(result.reason).toContain("no entry date with a full horizon");
    expect(result.reason).not.toContain("-1 entry");
  });
});

describe("rollingRun refuses before the engine when the gate refused", () => {
  it("returns a refusal rather than throwing, so the page still renders", () => {
    // The render path must not unmount. `computeOutcomes` throws on a refused gate —
    // that is `core/`'s contract — and `rollingRun` is the boundary that turns it into
    // the sentence this type already uses for every other refusal.
    const result = run(SNAPSHOT.series.day, PARAMS, refusedGate());

    expect(result.ok).toBe(false);
  });

  it("names the classifier's rule and reason, not a generic refusal", () => {
    const result = run(SNAPSHOT.series.day, PARAMS, refusedGate());

    if (result.ok) throw new Error("expected a refusal");
    expect(result.reason).toContain("registry-malformed");
    expect(result.reason).toContain("R01");
  });

  it("reports the gate's reason before the series' length", () => {
    // A short snapshot would otherwise be refused for its length. Reporting that
    // instead would hide the far more important fact that nothing was classified.
    const result = run(SNAPSHOT.series.day.slice(0, 5), PARAMS, refusedGate());

    if (result.ok) throw new Error("expected a refusal");
    expect(result.reason).toContain("registry-malformed");
    expect(result.reason).not.toContain("no entry date with a full horizon");
  });

  it("produces no distribution at all, rather than an empty one", () => {
    // An empty distribution would render as a set of zeroes, which reads as a
    // measurement. The refusal variant has no `distribution` field to read.
    const result = run(SNAPSHOT.series.day, PARAMS, refusedGate());

    expect(result).not.toHaveProperty("distribution");
  });
});
