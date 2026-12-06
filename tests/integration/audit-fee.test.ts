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
 *   - **Orca ±30%**: `$15.39` estimated against `$10.99` measured. The band's upper
 *     edge sits near where the day traded, so the candle-span overlap credited more
 *     time in range than the tape supports. The model overcharged 1.4x.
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
 *
 * ## Why the figures moved when the tape was re-recorded
 *
 * Every literal here is a re-measurement, not a re-baseline, and each delta has a
 * named cause. The tapes were rebuilt at schema version 2 to fix the price
 * orientation (A1) and the day-boundary filter (A2), so the previous figures were
 * measurements of the wrong quantity:
 *
 *   - **Orca ±30% measured `$5.49` → `$10.99`.** In v1, 50.54% of the volume —
 *     $77.26 M — was priced with the **quote** token's USD price and sat in a
 *     cluster near `$1.00`, far below the band's `$66.91` floor, so it contributed
 *     nothing. Base-normalised, that volume is priced in SOL and lands inside the
 *     band: in-band volume went `$39.06 M` → `$78.09 M`, a ratio of **1.9995**. The
 *     measured fee doubled because half the tape had been invisible, not because the
 *     arithmetic changed. Buckets fell 9,914 → 1,217 for the same reason: two price
 *     scales collapsed into one.
 *   - **PancakeSwap pages `8` → `9`, trades `2,397` → `2,403`.** The recorder now
 *     sends `include_anomalous=true` (A3), which reaches 6 flagged rows the default
 *     request never returns. They carry `$2.00` of volume, so the tape total is
 *     unchanged, but the row count and page count are not.
 *   - **PancakeSwap ±1% measured `$1.0481` → `$1.1299`.** Same cause as Orca, but
 *     the effect is subtler because both tokens here trade near `$1.00`. In v1,
 *     48.85% of the volume (`$491,818`) was priced at the **quote** token's USD
 *     price. On this pair that is a small relative offset, not a 70× scale error:
 *     measured across the buy rows, v1's price sat on average **+0.17% above** the
 *     true base price and above it on 979 of 1,193 rows. The ±1% band's upper edge
 *     is `1.004744`, so v1 pushed those buys just over the edge and dropped them.
 *     Re-priced at the base, they belong inside: in-band volume goes
 *     `$922,278` → `$994,220` while the day total stays at `$1,006,864.28` to the
 *     cent.
 *
 *     This was verified rather than assumed: re-fetching the day and rebuilding the
 *     histogram under both pricing rules reproduces the committed v1 and v2 in-band
 *     figures exactly (`$922,278.27` and `$994,219.67`), so the delta is the
 *     orientation fix and nothing else. Note that it is **not** per-row volume
 *     instability — the two files share the same 2,397 used rows and the same day
 *     total.
 *
 * ## What the Orca figures do not say
 *
 * `$10.99` is a floor from 69.36% of the day. Normalising it to a full day by
 * dividing by the coverage gives `$15.84` against the model's `$15.39`, so on a
 * like-for-like basis the model is **within 3%** — not the 1.4× overcharge the
 * `0.7137` ratio suggests. The tests below assert the ratio as the number the panel
 * prints; they do not assert it as a verdict about the model, because a prefix floor
 * cannot establish the direction of the gap. See the Phase 3 findings note.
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
    const coverage = audit(ORCA, 30).measured.coverage;

    expect(coverage.cause).toBe("prefix");
    if (coverage.cause === "no-candle-volume") return;
    expect(coverage.ratio).toBeCloseTo(0.6937, 3);
  });

  it("finds the model overcharged 1.4x on the widest band", () => {
    // At ±30% the band's upper edge reaches into where the day traded, so the
    // candle-span overlap claimed more time in range than the tape supports.
    //
    // `measuredUsd` is $10.99, up from $5.49 before the tape was rebuilt at schema
    // version 2: v1 priced 50.54% of the volume with the quote token's USD price,
    // putting it in a cluster near $1.00 and outside this band entirely. The ratio
    // is what the panel prints. It is not a verdict — the measured figure is a floor
    // from 69% of the day, and normalising it gives $15.84 against the model's
    // $15.39.
    const result = audit(ORCA, 30);

    expect(result.gap.estimatedUsd).toBeCloseTo(15.3942, 3);
    expect(result.gap.measuredUsd).toBeCloseTo(10.9869, 3);
    expect(result.gap.ratio).toBeCloseTo(0.7137, 3);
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
    const coverage = result.measured.coverage;

    expect(coverage.cause).toBe("prefix");
    if (coverage.cause === "no-candle-volume") return;
    expect(coverage.ratio).toBeGreaterThan(0.6);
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
    // 9 pages and 2,403 rows since the recorder began sending
    // `include_anomalous=true`: 6 flagged rows the default request never returns.
    // They carry $2.00 of volume, so the total below is unchanged.
    expect(tape.pages).toBe(9);
    expect(tape.trades).toBe(2403);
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
    //
    // `measuredUsd` is $1.1299, up from $1.0481: v1 priced 48.85% of the volume at
    // the quote token's USD price, which on this near-parallel pair put the buy rows
    // +0.17% above their true base price and pushed 979 of them over the band's
    // 1.004744 upper edge. Re-priced, they fall inside while the day total is
    // unchanged.
    const result = audit(PANCAKE, 1);

    expect(result.gap.estimatedUsd).toBeCloseTo(0.777, 3);
    expect(result.gap.measuredUsd).toBeCloseTo(1.1299, 3);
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
