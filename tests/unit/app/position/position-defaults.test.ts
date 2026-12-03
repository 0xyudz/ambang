import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import {
  DEFAULT_LOOKBACK_DAYS,
  DEFAULT_SIZE_USD,
  DEFAULT_WIDTH_PCT,
  defaultPosition,
} from "../../../../app/src/pages/position/position-defaults.js";
import { buildParams, modelFor } from "../../../../app/src/pages/configurator/param-fields.js";
import { prefillFeeTier } from "../../../../app/src/state/fee-prefill.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The default position, built by the form's own builder.
 *
 * The claim this file pins is that there is one place where the gas price, the
 * manual-deposit fraction and the model choice are decided. Constructing a
 * `SimParams` literal here would be a second copy of those three, and the copy that
 * drifts is always the one on the screen nobody opened that day.
 */

const RAYDIUM = JSON.parse(
  readFileSync(
    "data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
    "utf8",
  ),
) as Snapshot;

describe("the defaults", () => {
  it("sizes the position at the product's own default", () => {
    expect(DEFAULT_SIZE_USD).toBe(1000);
    expect(DEFAULT_WIDTH_PCT).toBe(10);
    expect(DEFAULT_LOOKBACK_DAYS).toBe(90);
  });

  it("builds the same parameters the configurator's builder would", () => {
    const params = defaultPosition(RAYDIUM);
    const feeTier = prefillFeeTier(RAYDIUM);

    expect(params).toEqual(
      buildParams({
        values: {
          size: DEFAULT_SIZE_USD,
          widthPct: DEFAULT_WIDTH_PCT,
          lookbackDays: DEFAULT_LOOKBACK_DAYS,
          feeTier: feeTier === null ? null : feeTier.value,
        },
        includeCosts: true,
        model: modelFor(RAYDIUM.pool.type),
      }),
    );
  });

  it("resolves the fee from the venue rather than reading a null off the snapshot", () => {
    // The committed snapshots record `feeTier: null`, so a default that read the
    // snapshot's field would be empty on every pool.
    const params = defaultPosition(RAYDIUM);

    expect(RAYDIUM.pool.feeTier).toBeNull();
    expect(params?.feeTier).toBe(0.0025);
  });

  it("turns costs on, because a cost-free net is the misleading one", () => {
    expect(defaultPosition(RAYDIUM)?.includeCosts).toBe(true);
  });

  it("picks the model from the pool's venue type", () => {
    expect(defaultPosition(RAYDIUM)?.model).toBe("clmm");
  });
});

describe("the lookback on a short snapshot", () => {
  it("asks for no more days than the snapshot holds", () => {
    // A short snapshot cannot answer a 90-day question, and asking anyway would make
    // the engine refuse a default the product chose.
    const short: Snapshot = {
      ...RAYDIUM,
      series: { day: RAYDIUM.series.day.slice(0, 40) },
    };

    expect(defaultPosition(short)?.lookbackDays).toBe(40);
  });

  it("keeps the full default when the snapshot is deep enough", () => {
    expect(defaultPosition(RAYDIUM)?.lookbackDays).toBe(DEFAULT_LOOKBACK_DAYS);
  });
});

describe("a venue with no known fee tier", () => {
  it("reports that it cannot build a position rather than assuming a free pool", () => {
    // An analysis that silently assumed a zero-fee pool would be answering a
    // different question. `null` makes the page say so.
    const unknownVenue: Snapshot = {
      ...RAYDIUM,
      pool: { ...RAYDIUM.pool, dex: "some-new-venue" },
    };

    expect(defaultPosition(unknownVenue)).toBeNull();
  });
});
