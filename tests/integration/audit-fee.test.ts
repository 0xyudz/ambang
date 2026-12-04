import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";

import { auditFee } from "../../application/audit-fee.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { readTape } from "../../adapters/storage/tape-writer.js";
import { computeBounds } from "../../core/engine/range/bounds.js";
import type { FeeAudit } from "../../core/types/fee-audit.js";
import type { SimParams } from "../../core/types/sim-params.js";
import type { Snapshot } from "../../core/types/snapshot.js";

/**
 * The fee audit, run against the tapes committed in `data/tapes/`.
 *
 * ## Why the numbers are literals
 *
 * These are recordings, not constructions. `data/tapes/{pool}/2026-12-03.json`
 * holds the actual trades fetched from `trades/range`, and the figures below are
 * what those files say. If the measurement changes, either the tape was replaced or
 * the arithmetic moved — both are worth a failure rather than a silently different
 * number on screen.
 *
 * ## The three findings
 *
 * The band is the run's own: `computeBounds(entryPrice, widthPct)` where
 * `entryPrice` is the first close of the 30-candle window. The tape covers the last
 * candle of the same snapshot, so the two describe the same position on the same day.
 *
 *   - **Orca ±30%**: `$15.39` estimated against `$5.49` measured. The band's upper
 *     edge sits near where the day traded, so the candle-span overlap credited more
 *     time in range than the tape supports. The model overcharged 2.8x.
 *   - **Orca ±1% to ±10%**: both `$0.00`. The band is above where the day traded —
 *     the window's entry was 95.59 and the day closed at 68.74 — so there is nothing
 *     to disagree about, and the panel says the two agree rather than inventing a
 *     discrepancy.
 *   - **PancakeSwap ±2% and wider**: `$1.14` against `$1.14`, to 0.04%. The band
 *     contains the whole candle, the fraction is exactly 1, and the model is right.
 *
 * ## Why one of these is allowed to be a lower bound
 *
 * The Orca tape is a **prefix**: one day needs 322 pages and the per-run quota is
 * 400, but the recording stopped at 400 pages covering 69.4% of the day. So its
 * measured figures are floors. The tests assert the floor and the coverage rather
 * than pretending the tape is complete.
 */

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const PANCAKE = "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy";
const DAY = "2026-12-03";
const LOOKBACK = 30;

function params(widthPct: number): SimParams {
  return {
    size: 1000,
    widthPct,
    lookbackDays: LOOKBACK,
    model: "clmm",
    includeCosts: true,
    gasUsd: 0.02,
    swappedFraction: 0.5,
    feeTier: 0.0025,
  };
}

function snapshotOf(pool: string): Snapshot {
  return readSnapshot(DATA_DIR, pool, "2026-12-04");
}

/** The entry price the run is centred on: the first close of the window. */
function entryPriceOf(pool: string): number {
  const window = snapshotOf(pool).series.day.slice(-LOOKBACK);
  return window[0]![4];
}

function audit(pool: string, widthPct: number): FeeAudit {
  const tape = readTape(DATA_DIR, pool, DAY);
  const outcome = auditFee({
    tape,
    bounds: computeBounds(entryPriceOf(pool), widthPct),
    params: params(widthPct),
    tvlUsd: Number(snapshotOf(pool).pool.reserveInUsd),
  });
  if (outcome.kind !== "audit") throw new Error(`expected an audit, got ${outcome.reason}`);
  return outcome;
}

describe("the recorded Orca tape", () => {
  it("is a prefix, so its measured fees are lower bounds", () => {
    const tape = readTape(DATA_DIR, ORCA, DAY);

    expect(tape.complete).toBe(false);
    expect(tape.pages).toBe(400);
    expect(tape.trades).toBe(120_000);
  });

  it("covers about 69% of the day's volume", () => {
    // 400 pages of 300 trades stops at 10:49 UTC, so the tape is a third short.
    expect(audit(ORCA, 30).measured.coverage).toBeCloseTo(0.6937, 3);
  });

  it("finds the model overcharged 2.8x on the widest band", () => {
    // At ±30% the band's upper edge reaches into where the day traded, so the
    // candle-span overlap claimed more time in range than the tape supports.
    const result = audit(ORCA, 30);

    expect(result.gap.estimatedUsd).toBeCloseTo(15.3942, 3);
    expect(result.gap.measuredUsd).toBeCloseTo(5.4947, 3);
    expect(result.gap.ratio).toBeCloseTo(0.3569, 3);
    expect(result.gap.complete).toBe(false);
  });

  it("reports agreement rather than a discrepancy when the band is empty", () => {
    // The window's entry was 95.59 and this day traded around 70, so a ±10% band
    // contains nothing. Both fees are zero, which is agreement, not a finding.
    const result = audit(ORCA, 10);

    expect(result.gap.estimatedUsd).toBe(0);
    expect(result.gap.measuredUsd).toBe(0);
    expect(result.gap.ratio).toBeNull();
    expect(result.measured.volumeInBandUsd).toBe(0);
  });

  it("measures zero rather than refusing, because the tape did record the day", () => {
    // A measured zero and an absent measurement are different claims. The tape
    // covers 69% of the day and no bucket lies in the band, so the answer is a
    // measured nothing.
    const result = audit(ORCA, 1);

    expect(result.measured.coverage).toBeGreaterThan(0.6);
    expect(result.measured.volumeInBandUsd).toBe(0);
  });

  it("attributes more volume as the band widens toward where the price traded", () => {
    const narrow = audit(ORCA, 10).measured.volumeInBandUsd;
    const wide = audit(ORCA, 30).measured.volumeInBandUsd;

    expect(narrow).toBeLessThan(wide);
  });
});

describe("the recorded PancakeSwap tape", () => {
  it("is complete, because a stable pair trades little enough to page through", () => {
    const tape = readTape(DATA_DIR, PANCAKE, DAY);

    expect(tape.complete).toBe(true);
    expect(tape.pages).toBe(8);
    expect(tape.trades).toBe(2397);
  });

  it("reconciles to the candle's own volume within 0.1%", () => {
    // The strongest evidence the recording is sound: the tape's total and the
    // candle's volume are independent API views of the same day.
    const tape = readTape(DATA_DIR, PANCAKE, DAY);
    const total = tape.histogram.volumes.reduce((sum, value) => sum + value, 0);

    expect(total / tape.candle.volumeUsd).toBeCloseTo(1.0004, 3);
  });

  it("agrees with the model on a band containing the whole candle", () => {
    // A band the price never left is the case the model gets right, and the audit
    // has to be able to say so instead of manufacturing a discrepancy.
    const result = audit(PANCAKE, 10);

    expect(result.gap.ratio).toBeCloseTo(1.0004, 3);
    expect(result.gap.complete).toBe(true);
  });

  it("finds the model undercharged on the narrowest band", () => {
    // At ±1% the band's lower edge cuts into the day's span, so the overlap credits
    // less than the time actually spent inside it.
    const result = audit(PANCAKE, 1);

    expect(result.gap.estimatedUsd).toBeCloseTo(0.777, 3);
    expect(result.gap.measuredUsd).toBeCloseTo(1.0481, 3);
    expect(result.gap.ratio).toBeGreaterThan(1);
  });

  it("reports a complete tape so the copy prints the fee as exact", () => {
    expect(audit(PANCAKE, 10).gap.complete).toBe(true);
  });
});

describe("the audit's band is the position's own", () => {
  it("matches computeBounds at the entry price the run used", () => {
    // The two fees must describe one position. If the band drifted, the comparison
    // would be between two different ranges and the gap would be meaningless.
    const expected = computeBounds(entryPriceOf(ORCA), 30);
    const result = audit(ORCA, 30);

    expect(result.lower).toBeCloseTo(expected.lower, 10);
    expect(result.upper).toBeCloseTo(expected.upper, 10);
  });

  it("narrows the band as the width narrows", () => {
    const narrow = audit(ORCA, 1);
    const wide = audit(ORCA, 30);

    expect(narrow.upper - narrow.lower).toBeLessThan(wide.upper - wide.lower);
  });
});

describe("the audit's unavailable states", () => {
  it("says no tape rather than measuring nothing when none is recorded", () => {
    const outcome = auditFee({
      tape: null,
      bounds: computeBounds(100, 10),
      params: params(10),
      tvlUsd: 1_000_000,
    });

    expect(outcome.kind).toBe("unavailable");
    if (outcome.kind !== "unavailable") return;
    expect(outcome.reason).toBe("no-tape");
  });

  it("says the share could not be derived when the TVL is zero", () => {
    const tape = readTape(DATA_DIR, ORCA, DAY);
    const outcome = auditFee({
      tape,
      bounds: computeBounds(entryPriceOf(ORCA), 30),
      params: params(30),
      tvlUsd: 0,
    });

    expect(outcome.kind).toBe("unavailable");
    if (outcome.kind !== "unavailable") return;
    expect(outcome.reason).toBe("no-share");
  });
});
