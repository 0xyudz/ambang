import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { simulate } from "../../../core/engine/simulate.js";
import { canonicalize } from "../../../core/hash/canonicalize.js";
import { digestWith } from "../../../core/hash/digest.js";
import type { AmbangConfig } from "../../../core/types/config.js";
import type { Candle } from "../../../core/types/candle.js";
import type { PoolMeta } from "../../../core/types/pool-meta.js";
import type { SimParams } from "../../../core/types/sim-params.js";
import type { SimulateInput } from "../../../core/types/simulate-io.js";

/**
 * Test 9: `simulate()` is pure.
 *
 * "Pure" here is not a stylistic preference. `scripts/verify.mjs` recomputes a
 * result on a judge's machine and compares it against an on-chain memo, so any
 * difference between two runs on two machines is a failed verification. The
 * output may contain no timestamp except the ones already in the candles, no
 * generated id, and no value that depends on the order the input object happened
 * to be built in.
 *
 * The fixture is a real recorded snapshot, not hand-written numbers.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const SNAPSHOT = JSON.parse(
  readFileSync(
    new URL(
      "../../../data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { readonly pool: PoolMeta; readonly series: { readonly day: readonly Candle[] } };

const CANDLES = SNAPSHOT.series.day;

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

function makeInput(overrides: Partial<SimulateInput> = {}): SimulateInput {
  return {
    pool: SNAPSHOT.pool,
    candles: CANDLES,
    params: PARAMS,
    config: CONFIG,
    now: "2026-12-03T00:00:00Z",
    resultId: "fixed-id",
    ...overrides,
  };
}

/** The stub hasher: deterministic, no `node:crypto`, so the test stays pure. */
function stubHasher(input: string): string {
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 31 + input.charCodeAt(index)) | 0;
  }
  return `stub:${hash}`;
}

describe("test 9 — simulate() is pure", () => {
  it("returns an identical hash for two calls with the same input", () => {
    const first = digestWith(stubHasher, simulate(makeInput()));
    const second = digestWith(stubHasher, simulate(makeInput()));

    expect(first).toBe(second);
  });

  it("returns byte-identical canonical JSON, not merely equal objects", () => {
    const first = canonicalize(simulate(makeInput()));
    const second = canonicalize(simulate(makeInput()));

    expect(first).toBe(second);
  });

  it("does not mutate the input", () => {
    const input = makeInput();
    const before = canonicalize(input);

    simulate(input);

    expect(canonicalize(input)).toBe(before);
  });

  it("gives the same hash when the params object is built in a different order", () => {
    // Insertion order must not reach the hash. `canonicalize` sorts keys, and
    // this is the test that proves the engine does not smuggle order in.
    const reordered = {
      feeTier: PARAMS.feeTier,
      swappedFraction: PARAMS.swappedFraction,
      gasUsd: PARAMS.gasUsd,
      includeCosts: PARAMS.includeCosts,
      model: PARAMS.model,
      lookbackDays: PARAMS.lookbackDays,
      widthPct: PARAMS.widthPct,
      size: PARAMS.size,
    } as SimParams;

    const a = digestWith(stubHasher, simulate(makeInput()));
    const b = digestWith(stubHasher, simulate(makeInput({ params: reordered })));

    expect(b).toBe(a);
  });

  it("contains no timestamp other than the candle ones", () => {
    const output = simulate(makeInput());
    const candleTimestamps = new Set(CANDLES.map((candle) => candle[0]));

    for (const row of output.series) {
      expect(candleTimestamps.has(row.t)).toBe(true);
    }

    // `now` is passed in and must not appear anywhere in the output.
    expect(canonicalize(output)).not.toContain("2026-12-03");
  });

  it("does not depend on resultId, because it never uses it", () => {
    // `resultId` exists for the receipt, which is built in the application layer.
    // If it leaked into the output, two runs of the same simulation would hash
    // differently for no reason.
    const a = canonicalize(simulate(makeInput({ resultId: "a" })));
    const b = canonicalize(simulate(makeInput({ resultId: "b" })));

    expect(a).toBe(b);
  });
});
