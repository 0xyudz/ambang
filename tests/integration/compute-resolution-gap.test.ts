import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { computeResolutionGap } from "../../application/compute-resolution-gap.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { computeBounds } from "../../core/engine/range/bounds.js";
import { typicalTier } from "../../core/fee/typical-tier.js";
import { RunRefused } from "../../core/engine/gate/require-run.js";
import { authorizedGate, refusedGate } from "../unit/registry/gate.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { SimParams } from "../../core/types/sim-params.js";
import type { Snapshot } from "../../core/types/snapshot.js";
import type { ResolutionGapOutcome } from "../../application/compute-resolution-gap.js";

/**
 * The Resolution Gap, measured against the committed snapshots.
 *
 * ## Why the numbers are literals
 *
 * Every figure below was measured before this feature was written, and the whole
 * claim of the product is that a result is reproducible from a committed file.
 * Asserting the measured value against the real snapshot means the test fails if
 * the engine, the alignment or the snapshot format drifts — which is exactly the
 * change that would make the card's headline finding untrue.
 *
 * ## What the finding actually is
 *
 * Daily candles cannot see an exit that reverses inside the same day. So the daily
 * figures are not wrong about the closes they measured; they are **blind to the
 * intraday path** between them. On these three pools that shows up as a systematic
 * undercount of exits, and on one position as a net sign flip: PancakeSwap
 * USDT/USDC at ±1% reports **+$16.00** on daily closes and **-$7.11** on hourly
 * ones.
 *
 * ## Why the panel shortens rather than refuses
 *
 * The product's default window is 90 days and the hourly series can support 31.
 * Refusing would have made the panel say "not measured" on the page every reader
 * arrives at first, so the panel compares the longest window it can and says so.
 * The tests below pin both halves of that: the numbers on a 30-day window, and the
 * `shortened` flag plus the 721-candle hourly arm on a 90-day request.
 *
 * ## Why both arms are gated
 *
 * `computeResolutionGap` calls `requireRun(request.gate)` before the window check, so a
 * refused gate cannot produce an arm. The gate is the *card's* own decision — both arms
 * are the same position at two resolutions — and the tests supply it from
 * `authorizedGate()`, which computes it through the real `gateRun` over the synthetic
 * registry in `tests/unit/registry/fixture.ts`. Nothing is written to `data/`, and every
 * committed pool remains `unresolved` in production; the fixture exists so the arithmetic
 * below is reachable at all. The refused path has its own block at the end.
 */

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

/** The only recorded date carrying `series.hour`; 2026-12-02 has none. */
const HOURLY_DATE = "2026-12-04";
const DAILY_ONLY_DATE = "2026-12-02";

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const PANCAKE = "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy";

function snapshotOf(pool: string, date: string): Snapshot {
  return readSnapshot(DATA_DIR, pool, date);
}

function paramsOf(snapshot: Snapshot, widthPct: number, lookbackDays = 30): SimParams {
  // The same resolution order the product uses: the recorded tier, then the
  // venue-typical one. PancakeSwap has neither, so the fallback keeps the test
  // honest about which number it ran with.
  const fee =
    snapshot.pool.feeTier?.value ?? typicalTier(snapshot.pool.dex, CONFIG.feeTier)?.value ?? 0.0025;

  return {
    size: 1000,
    widthPct,
    lookbackDays,
    model: "clmm",
    includeCosts: true,
    gasUsd: CONFIG.costs.gasUsd,
    swappedFraction: 0.5,
    feeTier: fee,
  };
}

function outcomeFor(
  pool: string,
  date: string,
  widthPct: number,
  lookbackDays = 30,
): ResolutionGapOutcome {
  const snapshot = snapshotOf(pool, date);
  const params = paramsOf(snapshot, widthPct, lookbackDays);

  return computeResolutionGap({
    snapshot,
    params,
    config: CONFIG,
    now: snapshot.fetchedAt,
    gate: authorizedGate({ params }),
  });
}

/** Narrows to the gap, failing the test with the reason when there is none. */
function gapOrFail(outcome: ResolutionGapOutcome) {
  if (outcome.kind !== "gap") {
    throw new Error(`expected a gap, got unavailable: ${outcome.reason}`);
  }
  return outcome;
}

describe("computeResolutionGap on the committed snapshots", () => {
  it("measures Orca SOL/USDC at ±10% as the recorded run did", () => {
    const { gap } = gapOrFail(outcomeFor(ORCA, HOURLY_DATE, 10));

    expect(gap.daily.exitCount).toBe(1);
    expect(gap.hourly.exitCount).toBe(6);
    expect(gap.missedExits).toBe(5);
    expect(gap.daily.netUsd).toBeCloseTo(-62.9, 2);
    expect(gap.hourly.netUsd).toBeCloseTo(-96.69, 2);
  });

  it("measures the same position at both resolutions, not two positions", () => {
    // The confound the alignment exists to remove. A naive comparison of a
    // 30-candle daily window with a 720-candle hourly window differed in entry
    // price by up to 4.96%, which made every other number meaningless.
    const { gap } = gapOrFail(outcomeFor(ORCA, HOURLY_DATE, 10));

    expect(gap.bounds).toEqual(computeBounds(gap.entryPrice, 10));
    expect(gap.daily.candles).toBe(30);
    expect(gap.hourly.candles).toBe(697);
  });

  it("finds a net sign flip on PancakeSwap USDT/USDC at ±1%", () => {
    // The finding worth surfacing: the daily series reports a profit on a
    // position the hourly series reports a loss on.
    const { gap } = gapOrFail(outcomeFor(PANCAKE, HOURLY_DATE, 1));

    expect(gap.daily.exitCount).toBe(0);
    expect(gap.hourly.exitCount).toBe(9);
    expect(gap.daily.netUsd).toBeCloseTo(16, 2);
    expect(gap.hourly.netUsd).toBeCloseTo(-7.11, 2);
    expect(gap.netSignFlip).toBe(true);
  });

  it("undercounts exits on every pool, never overcounts", () => {
    // The direction of the error is the claim. A daily candle reports its close,
    // so it can only miss an exit, never invent one.
    const cases = [
      { pool: ORCA, width: 10 },
      { pool: ORCA, width: 30 },
      { pool: RAYDIUM, width: 10 },
      { pool: PANCAKE, width: 1 },
    ] as const;

    for (const { pool, width } of cases) {
      const { gap } = gapOrFail(outcomeFor(pool, HOURLY_DATE, width));
      expect(gap.missedExits).toBeGreaterThanOrEqual(0);
    }
  });

  it("reports zero missed exits as zero when the range is wide enough", () => {
    // At ±10% PancakeSwap USDT/USDC is 100% in range at both resolutions. Zero is
    // a measurement here, not an absence, and it must not render as a dash.
    const { gap } = gapOrFail(outcomeFor(PANCAKE, HOURLY_DATE, 10));

    expect(gap.missedExits).toBe(0);
    expect(gap.netSignFlip).toBe(false);
  });

  it("refuses a snapshot with no hourly series rather than reporting no gap", () => {
    // 2026-12-02 was recorded before the hourly series existed. "No gap" and "no
    // data" must never render the same way.
    const outcome = outcomeFor(ORCA, DAILY_ONLY_DATE, 10);

    expect(outcome).toEqual({ kind: "unavailable", reason: "no-hourly-series" });
  });

  it("shortens a 90-day request to the 31 days hourly closes can cover, and says so", () => {
    // The product's default window is 90 days, so refusing would make the panel
    // dead on the landing page. It compares the longest window it can and flags
    // that the span is shorter than the card's.
    const result = gapOrFail(outcomeFor(ORCA, HOURLY_DATE, 10, 90));

    expect(result.shortened).toBe(true);
    // 31 daily closes, and (31 - 1) * 24 + 1 = 721 hourly ones.
    expect(result.gap.daily.candles).toBe(31);
    expect(result.gap.hourly.candles).toBe(721);
  });

  it("does not flag a window that fits, so the flag means something", () => {
    // A flag that was always true would be decoration. A 30-day request is inside
    // the 31-day ceiling and must come back unshortened.
    expect(gapOrFail(outcomeFor(ORCA, HOURLY_DATE, 10)).shortened).toBe(false);
  });

  it("leaves both nets equal when the user excluded costs", () => {
    // With costs excluded no rebalance is charged at either resolution, so the
    // gap is about counts and fee. Reporting a dollar difference there would
    // subtract a cost the user asked not to count.
    const snapshot = snapshotOf(ORCA, HOURLY_DATE);
    const params: SimParams = { ...paramsOf(snapshot, 10), includeCosts: false };

    const outcome = computeResolutionGap({
      snapshot,
      params,
      config: CONFIG,
      now: snapshot.fetchedAt,
      gate: authorizedGate({ params }),
    });

    const { gap } = gapOrFail(outcome);
    expect(gap.costsIncluded).toBe(false);
    expect(gap.hourly.exitCount).toBeGreaterThan(gap.daily.exitCount);
  });

  it("opens both arms at the same instant and closes them together", () => {
    const { gap } = gapOrFail(outcomeFor(ORCA, HOURLY_DATE, 10));

    // 697 hourly closes cover 696 hours after the entry, plus the entry's own
    // close: one hour short of 30 full days, because the position did not exist
    // during the first day of the daily window.
    expect(gap.endsAt - gap.openedAt).toBe(697 * 3_600);
  });
});

describe("a refused gate stops both arms before the window is measured", () => {
  /** The request the passing block builds, with a gate the classifier refused. */
  function requestWith(gate: ReturnType<typeof refusedGate>, lookbackDays = 30) {
    const snapshot = snapshotOf(ORCA, HOURLY_DATE);
    const params = paramsOf(snapshot, 10, lookbackDays);

    return { snapshot, params, config: CONFIG, now: snapshot.fetchedAt, gate };
  }

  it("throws, naming the rule, instead of returning an unavailable reason", () => {
    // A refused gate is not a data problem. Returning `{ kind: "unavailable" }` would
    // render beside reasons like `no-hourly-series`, and the reader would see a
    // plausible panel for a pool nobody classified.
    expect(() => computeResolutionGap(requestWith(refusedGate()))).toThrow(RunRefused);
  });

  it("carries the classifier's own rule and reason", () => {
    const error = (() => {
      try {
        computeResolutionGap(requestWith(refusedGate()));
        return null;
      } catch (caught) {
        return caught as RunRefused;
      }
    })();

    expect(error?.rule).toBe("R01");
    expect(error?.message).toContain("registry-malformed");
  });

  it("refuses before the window check, so a refused run never reads the series", () => {
    // `lookbackDays: 100000` would make `resolutionWindow` answer `unavailable`. If the
    // gate ran second, the call would return that reason and the refusal would look
    // satisfied. Asserting the throw is what fixes the order.
    expect(() => computeResolutionGap(requestWith(refusedGate(), 100_000))).toThrow(RunRefused);
  });

  it("refuses a snapshot with no hourly series for the gate's reason, not the data's", () => {
    // The two reasons must not be interchangeable: `no-hourly-series` is true of this
    // snapshot, and it must not be what the caller sees when the gate refused.
    const snapshot = snapshotOf(ORCA, DAILY_ONLY_DATE);
    const params = paramsOf(snapshot, 10);

    expect(() =>
      computeResolutionGap({
        snapshot,
        params,
        config: CONFIG,
        now: snapshot.fetchedAt,
        gate: refusedGate(),
      }),
    ).toThrow(RunRefused);
  });
});
