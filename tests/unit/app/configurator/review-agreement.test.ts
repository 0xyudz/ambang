import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import { reviewData } from "../../../../app/src/pages/configurator/review-data.js";
import { widthContext } from "../../../../app/src/pages/configurator/width-context.js";
import { widthPctOf, lookbackOf } from "../../../../app/src/pages/configurator/form-window.js";
import { modelFor } from "../../../../app/src/pages/configurator/param-fields.js";
import { simulate } from "../../../../core/engine/simulate.js";
import { fractionInRangeSeries } from "../../../../core/engine/range/fraction-in-range.js";
import type { SimulationParamsState } from "../../../../app/src/pages/configurator/useSimulationParams.js";
import type { FieldName } from "../../../../app/src/pages/configurator/param-fields.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The configure step's numbers, checked against the engine that will run them.
 *
 * ## Why this is the most important test in Phase 2
 *
 * The configure step now shows a reader a range, an entry price, an envelope and an
 * in-range share *before* they press Run. Every one of those is a prediction about what
 * the result card will say. If any of them disagreed with the engine, the product would
 * have taught the reader one number and then reported another — and the reader would have
 * no way to tell which was wrong.
 *
 * `bounds-preview.test.ts` already pins the bounds against `computeBounds`. This file
 * closes the rest of the gap by running the real engine on a real committed snapshot and
 * comparing its output, field by field, with what the review layer produced from the same
 * form state. Nothing here re-implements a formula: the comparison is the assertion.
 *
 * ## Why the real snapshot and not a fixture
 *
 * The three figures that can drift — entry price, spot, in-range share — all depend on
 * the shape of the series. A synthetic flat series would make several wrong
 * implementations agree with the engine, because on flat prices every centring choice and
 * every window slice produces the same answer. The Raydium SOL/USDC snapshot has a real
 * gap between entry and spot, which is what makes the entry-price assertion mean
 * something.
 *
 * ## Why the fee tier is typed rather than pre-filled
 *
 * The snapshot records `feeTier: null` and the form opens with the venue-typical tier.
 * The engine needs a number, so the test types one — and states it as the user's own
 * claim, which is what the configure step's provenance table says it is.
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
) as Snapshot;

const CANDLES = SNAPSHOT.series.day;
const POOL = SNAPSHOT.pool as PoolMeta;

/** The form as a reader leaves it: 1,000 USD, ±10%, 90 days, 0.30% typed. */
const RAW: Readonly<Record<FieldName, string>> = {
  size: "1000",
  widthPct: "10",
  lookbackDays: "90",
  feeTier: "0.30",
};

function form(overrides: Partial<Record<FieldName, string>> = {}): SimulationParamsState {
  const raw = { ...RAW, ...overrides };

  return {
    fields: {
      size: { raw: raw.size, error: null },
      widthPct: { raw: raw.widthPct, error: null },
      lookbackDays: { raw: raw.lookbackDays, error: null },
      feeTier: { raw: raw.feeTier, error: null },
    },
    setField: () => undefined,
    includeCosts: true,
    setIncludeCosts: () => undefined,
    params: null,
    blocker: null,
    feeTierDraft: { value: 0.003, source: "user" },
  };
}

/** The parameters the review's raw fields describe, built the way the form builds them. */
function paramsOf(state: SimulationParamsState): SimParams {
  return {
    size: Number(state.fields.size.raw),
    widthPct: widthPctOf(state),
    lookbackDays: lookbackOf(state),
    model: modelFor(POOL.type),
    includeCosts: state.includeCosts,
    gasUsd: CONFIG.costs.gasUsd,
    swappedFraction: CONFIG.costs.slippageCoefficient,
    feeTier: state.feeTierDraft?.value ?? Number(state.fields.feeTier.raw) / 100,
  };
}

function run(state: SimulationParamsState) {
  return simulate({
    pool: POOL,
    candles: CANDLES,
    params: paramsOf(state),
    config: CONFIG,
    now: "2026-12-03T00:00:00Z",
    resultId: "review-agreement",
  });
}

function reviewOf(state: SimulationParamsState) {
  return reviewData(state, SNAPSHOT);
}

function observationOf(review: ReturnType<typeof reviewData>, id: string): string {
  const item = review.observations.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`no observation ${id}`);
  if (typeof item.value !== "string") throw new Error(`${id} was missing: ${item.value.reason}`);
  return item.value;
}

describe("the configure step predicts the engine's own entry price", () => {
  const state = form();
  const review = reviewOf(state);
  const output = run(state);

  it("centres the range where the engine centres it", () => {
    // The engine slices the window and takes `candles[0].close`. If the preview used the
    // whole series' first close, or spot, the bounds would sit around a different price
    // and every figure on the result card would describe a range nobody configured.
    expect(output.entryPrice).toBe(CANDLES.slice(CANDLES.length - 90)[0]![4]);
    expect(review.bounds.ok && review.bounds.entryPrice).toBe(output.entryPrice);
  });

  it("reports the same spot, and it is not the entry price", () => {
    // The guard that makes the assertion above meaningful: on this snapshot the two are
    // far apart, so a preview that swapped them could not pass both.
    expect(output.spot).toBe(CANDLES[CANDLES.length - 1]![4]);
    expect(review.bounds.ok && review.bounds.spot).toBe(output.spot);
    expect(output.spot).not.toBe(output.entryPrice);
  });

  it("draws the same two bounds the engine will use", () => {
    expect(review.bounds.ok && review.bounds.bounds).toEqual(output.bounds);
  });

  it("formats the entry price into the observation the reader actually sees", () => {
    // The observation is a string, so this asserts the number survived formatting rather
    // than only that it was computed.
    expect(observationOf(review, "entry")).toContain(output.entryPrice.toFixed(2));
  });
});

describe("the configure step's in-range share is the engine's time in range", () => {
  it("matches `summary.timeInRange` exactly, not approximately", () => {
    // Both call `fractionInRangeSeries` on the same window and bounds. Equality rather
    // than closeness: a tolerance here would hide the drift this test exists to catch.
    const state = form();
    const output = run(state);
    const context = widthContext(CANDLES, widthPctOf(state), lookbackOf(state));

    expect(context).not.toBeNull();
    expect(output.summary.timeInRange).toBe(context?.fractionInRange);
  });

  it("matches it at every width, not just the default", () => {
    // A share that only agreed at ±10% would be a coincidence of this snapshot's shape.
    for (const widthPct of ["2", "5", "10", "25", "40"]) {
      const state = form({ widthPct });
      const context = widthContext(CANDLES, widthPctOf(state), lookbackOf(state));

      expect(run(state).summary.timeInRange, `±${widthPct}%`).toBe(context?.fractionInRange);
    }
  });

  it("matches it at every lookback the snapshot can fill", () => {
    for (const lookbackDays of ["30", "90", "180"]) {
      const state = form({ lookbackDays });
      const context = widthContext(CANDLES, widthPctOf(state), lookbackOf(state));

      expect(run(state).summary.timeInRange, `${lookbackDays} days`).toBe(
        context?.fractionInRange,
      );
    }
  });

  it("reports the same share when the window is recomputed from the review's own data", () => {
    // The chain the configure step actually uses: review → widthContext → observation.
    // This asserts the composition, so a change to `reviewData` that read a different
    // window would fail here even though both source functions still agreed.
    const state = form();
    const review = reviewOf(state);
    const share = observationOf(review, "in-range");

    expect(share).toBe(`${Math.round((run(state).summary.timeInRange ?? 0) * 100)}% of 90 days`);
  });
});

describe("the configure step's envelope is the window the engine reads", () => {
  it("spans the window's own high and low, not the whole snapshot's", () => {
    const window = CANDLES.slice(CANDLES.length - 90);
    const high = Math.max(...window.map((candle) => candle[2]));
    const low = Math.min(...window.map((candle) => candle[3]));
    const review = reviewOf(form());

    // Candle tuple order is `[ts, open, high, low, close, volume]`: high is index 2 and
    // low is index 3. Swapping them yields a range that looks plausible and is wrong in
    // both directions, which is why the slots are named here.
    expect(observationOf(review, "envelope")).toBe(`$${low.toFixed(2)} – $${high.toFixed(2)}`);
  });

  it("agrees with the engine about which window was read", () => {
    // A 30-day lookback and a 180-day one must produce different envelopes on this
    // snapshot; if they did not, the assertion above could pass on the wrong window.
    const short = reviewOf(form({ lookbackDays: "30" }));
    const long = reviewOf(form({ lookbackDays: "180" }));

    expect(observationOf(short, "envelope")).not.toBe(observationOf(long, "envelope"));
  });
});

describe("the configure step never predicts a figure it cannot support", () => {
  it("shows no bounds and no share for a window the snapshot cannot fill", () => {
    const review = reviewOf(form({ lookbackDays: "900" }));

    expect(review.bounds.ok).toBe(false);
    expect(widthContext(CANDLES, 10, 900)).toBeNull();
  });

  it("computes no fee, IL or net figure anywhere in the review", () => {
    // The configure step must not be able to promise an outcome. The strongest available
    // check is that no observation carries one: the five facts are all prices, a window
    // and a share, and the result card is the only screen that shows a fee or an IL.
    const review = reviewOf(form());
    const ids = review.observations.map((item) => item.id);

    expect(ids).toEqual(["span", "entry", "spot", "envelope", "in-range"]);
  });
});

describe("fractionInRangeSeries, as both screens call it", () => {
  it("is the same function the engine's summary uses", () => {
    // Named so a future refactor that gave the configure step its own implementation has
    // to delete this assertion deliberately.
    const state = form();
    const output = run(state);
    const window = CANDLES.slice(CANDLES.length - 90);

    expect(fractionInRangeSeries(window, output.bounds)).toBe(output.summary.timeInRange);
  });
});
