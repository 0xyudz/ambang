import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { enumerateEntryDates } from "../../../../core/engine/rolling/entry-dates.js";
import { computeOutcomes } from "../../../../core/engine/rolling/outcomes.js";
import { summarizeOutcomes } from "../../../../core/engine/rolling/percentiles.js";
import { RunRefused } from "../../../../core/engine/gate/require-run.js";
import { simulate } from "../../../../core/engine/simulate.js";
import { authorizedGate, refusedGate } from "../../../unit/registry/gate.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateInput } from "../../../../core/types/simulate-io.js";

/**
 * The rolling distribution is measured against the committed Raydium snapshot,
 * unmodified. No synthetic prices in the real-data block.
 *
 * A separate block uses a synthetic series on purpose: a zero-price candle is the
 * only way to make one entry fail while the others succeed, and the whole point of
 * the failure accounting is that one bad window must not abort the run.
 *
 * ## Why every run here is gated
 *
 * `computeOutcomes` takes a `RunGate` and calls `requireRun` before it resolves a single
 * start index (Phase 3.12 §7.7). A suite that passed a gate only where convenient would
 * not notice if that check were deleted, so the refused path has its own block below.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const SNAPSHOT = JSON.parse(
  readFileSync(
    new URL(
      "../../../../data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { readonly pool: SimulateInput["pool"]; readonly series: { readonly day: readonly Candle[] } };

const CANDLES = SNAPSHOT.series.day;

/** `lookbackDays` is 90 on purpose: `computeOutcomes` must override it. */
const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.003,
};

const BASE: SimulateInput = {
  pool: SNAPSHOT.pool,
  candles: CANDLES,
  params: PARAMS,
  config: CONFIG,
  now: "2026-12-03T00:00:00Z",
  resultId: "rolling-test",
};

const HORIZON = CONFIG.rolling.horizonDays;
const ENTRY_DATES = enumerateEntryDates(CANDLES, HORIZON, CONFIG.rolling.minEntryDates);

/**
 * The gate every run in this file is behind.
 *
 * `computeOutcomes` takes a `RunGate` and calls `requireRun` before it resolves a single
 * start index, so the engine cannot be reached without one. The gate here is computed by
 * `authorizedGate()`, which runs the real `gateRun` over the synthetic registry in
 * `tests/unit/registry/fixture.ts` — the same function production calls, over evidence a
 * test supplied. It is not a hand-written authorization: `classify` produced it, and
 * `authorizeRun` checked the requested model against the family it found.
 *
 * The refusal path is asserted separately below, because a suite that only ever passes a
 * granted gate would not notice if the check were deleted.
 */
const GATE = authorizedGate({ params: PARAMS });

const RESULT = computeOutcomes(BASE, ENTRY_DATES, HORIZON, GATE);

describe("the measured distribution on the committed snapshot", () => {
  it("has 187 possible 30-day entry dates in 216 candles", () => {
    // 216 - 30 + 1 = 187.
    expect(ENTRY_DATES).toHaveLength(187);
  });

  it("simulates every one of them without a failure", () => {
    // Entry-centred bounds mean the entry price is always inside its own range, so
    // no width can make `concentratedIl` reject a window on clean data.
    expect(RESULT.outcomes).toHaveLength(187);
    expect(RESULT.failures).toHaveLength(0);
  });

  it("pins the first entry's outcome", () => {
    // Entry at the first candle, 30 days, widthPct 10, $1,000.
    const first = RESULT.outcomes[0]!;

    expect(first.netUsd).toBeCloseTo(156.811335, 6);
    expect(first.netPct).toBeCloseTo(0.156811335, 8);
    expect(first.exitCount).toBe(2);
    expect(first.timeInRange).toBeCloseTo(0.797265, 6);
  });

  it("pins the distribution a judge would read", () => {
    const distribution = summarizeOutcomes(RESULT.outcomes, RESULT.failures.length);

    expect(distribution.count).toBe(187);
    expect(distribution.failures).toBe(0);
    expect(distribution.winRate).toBeCloseTo(0.716578, 6);
    expect(distribution.median).toBeCloseTo(101.290076, 4);
    expect(distribution.p5).toBeCloseTo(-71.883172, 4);
    expect(distribution.p95).toBeCloseTo(298.685915, 4);
    expect(distribution.worst).toBeCloseTo(-137.544504, 4);
    expect(distribution.best).toBeCloseTo(459.270379, 4);
  });

  it("reports a p5 below zero, which is the point of reporting p5", () => {
    // The fifth-percentile path loses money. A summary that only showed the median
    // would hide that.
    expect(summarizeOutcomes(RESULT.outcomes, 0).p5!).toBeLessThan(0);
  });
});

describe("each outcome is a real simulation of its own window", () => {
  it("matches a direct simulate over the same window with the horizon as lookback", () => {
    // Proves two things at once: the window starts at the entry candle, and
    // `lookbackDays` is overridden by the horizon rather than inherited from base.
    const first = RESULT.outcomes[0]!;
    const direct = simulate({
      ...BASE,
      candles: CANDLES.slice(0, HORIZON),
      params: { ...PARAMS, lookbackDays: HORIZON },
    });

    expect(first.netUsd).toBeCloseTo(direct.summary.netUsd, 10);
  });

  it("does not silently use the base lookback of 90 days", () => {
    // The 90-day single simulation on this snapshot nets 450.535; a 30-day entry
    // from the first candle nets 156.811. If the override were missing, the first
    // outcome would be the 90-day number.
    expect(RESULT.outcomes[0]!.netUsd).not.toBeCloseTo(450.535312, 3);
  });

  it("returns outcomes in ascending entry order", () => {
    for (let index = 1; index < RESULT.outcomes.length; index += 1) {
      expect(RESULT.outcomes[index]!.entryTs).toBeGreaterThan(
        RESULT.outcomes[index - 1]!.entryTs,
      );
    }
  });

  it("gives every outcome an entryTs that was asked for", () => {
    const asked = new Set(ENTRY_DATES);

    for (const outcome of RESULT.outcomes) {
      expect(asked.has(outcome.entryTs)).toBe(true);
    }
  });

  it("reports netPct as a fraction of size, not points", () => {
    for (const outcome of RESULT.outcomes.slice(0, 10)) {
      expect(outcome.netPct).toBeCloseTo(outcome.netUsd / PARAMS.size, 12);
    }
  });
});

describe("failing entries do not abort the run", () => {
  const DAY = 86_400;
  const START = 1_700_000_000;

  /** 40 candles; index 5 closes at zero, which no price model can use. */
  function seriesWithBadCandle(): readonly Candle[] {
    const candles: Candle[] = Array.from({ length: 40 }, (_, index) => [
      START + index * DAY,
      100,
      101,
      99,
      100,
      1_000,
    ]);
    candles[5] = [START + 5 * DAY, 0, 0, 0, 0, 0];

    return candles;
  }

  const candles = seriesWithBadCandle();
  const dates = enumerateEntryDates(candles, 10, 1);
  const result = computeOutcomes({ ...BASE, candles }, dates, 10, GATE);

  it("collects every entry whose window contains the bad candle", () => {
    // A zero close poisons the whole window it sits in, not only the window that
    // starts on it: every daily row is valued against that candle. With a 10-day
    // horizon, entries 0..5 all include index 5, so 6 of 31 fail. This is exactly
    // the clustering the contract warns about — failures are not spread evenly, so
    // dropping them would bias the distribution.
    expect(result.failures).toHaveLength(6);
    expect(result.failures.map((failure) => failure.entryTs)).toEqual(
      [0, 1, 2, 3, 4, 5].map((index) => START + index * DAY),
    );
  });

  it("keeps the reason for each failure, so the caller can show why", () => {
    // Entries 0..4 fail while valuing a daily row at the zero candle; entry 5 fails
    // earlier, because its entry price itself is zero.
    expect(result.failures[0]!.reason).toMatch(/priceNow must be a positive finite number/);
    expect(result.failures[5]!.reason).toMatch(/positive finite number/);
  });

  it("still returns every entry outside the bad window", () => {
    // 31 possible dates minus the 6 whose window contains index 5.
    expect(dates).toHaveLength(31);
    expect(result.outcomes).toHaveLength(25);
  });

  it("summarises the successes with the failure count beside them", () => {
    // The count is what stops a 25-sample summary from being read as a 31-sample
    // one.
    const distribution = summarizeOutcomes(result.outcomes, result.failures.length);

    expect(distribution.count).toBe(25);
    expect(distribution.failures).toBe(6);
  });
});

describe("a caller mistake throws instead of becoming a failure", () => {
  it("rejects an entry date that is not in the snapshot", () => {
    // This should never happen when the dates come from `enumerateEntryDates`.
    // Counting it as a failure would hide a bug behind a plausible number.
    expect(() => computeOutcomes(BASE, [123], HORIZON, GATE)).toThrow(/has no 30-day window/);
  });

  it("rejects an entry with too little data after it", () => {
    // The last candle has no 30-day window.
    const lastTs = CANDLES.at(-1)![0];

    expect(() => computeOutcomes(BASE, [lastTs], HORIZON, GATE)).toThrow(RangeError);
  });

  it("rejects a non-positive horizon", () => {
    expect(() => computeOutcomes(BASE, ENTRY_DATES.slice(0, 3), 0, GATE)).toThrow(/horizonDays/);
  });

  it("does not mutate the candle series", () => {
    const before = CANDLES.length;
    computeOutcomes(BASE, ENTRY_DATES.slice(0, 3), HORIZON, GATE);

    expect(CANDLES).toHaveLength(before);
  });
});

describe("the engine is unreachable behind a refused gate", () => {
  it("throws before resolving a single entry date", () => {
    // `gateRefusal` would be the polite form, but this is `core/`: a surface that
    // received a refused gate and called the engine anyway is a programming error, and
    // the throw names the rule so a caller that catches it can still say which check
    // failed.
    expect(() => computeOutcomes(BASE, ENTRY_DATES, HORIZON, refusedGate())).toThrow(RunRefused);
  });

  it("names the rule that refused, not a generic message", () => {
    const refusal = catchRefusal(() => computeOutcomes(BASE, ENTRY_DATES, HORIZON, refusedGate()));

    expect(refusal.rule).toBe("R01");
    expect(refusal.message).toContain("registry-malformed");
  });

  it("refuses before the horizon check, so a refused run never reads the series", () => {
    // A zero horizon is a caller mistake and throws too. If the gate ran second, this
    // would throw the horizon error and the gate would look satisfied.
    const refusal = catchRefusal(() => computeOutcomes(BASE, ENTRY_DATES, 0, refusedGate()));

    expect(refusal).toBeInstanceOf(RunRefused);
  });
});

/** The error a call throws, so a test can assert on its fields. */
function catchRefusal(call: () => unknown): Error & { readonly rule?: string } {
  try {
    call();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }

  throw new Error("expected the call to throw");
}
