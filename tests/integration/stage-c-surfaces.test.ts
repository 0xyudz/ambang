import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import { runSimulation, SimulationRefused } from "../../application/run-simulation.js";
import { compareVenues } from "../../application/compare-venues.js";
import { computeResolutionGap } from "../../application/compute-resolution-gap.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import { computeOutcomes } from "../../core/engine/rolling/outcomes.js";
import { stabilityRowAt } from "../../core/engine/stability/stability-grid.js";
import { RunRefused } from "../../core/engine/gate/require-run.js";
import { simulate } from "../../core/engine/simulate.js";
import { FEE_CHECKS } from "../../app/src/pages/judge-lab/check-fee.js";
import { HASH_CHECKS } from "../../app/src/pages/judge-lab/check-hash.js";
import { IL_CHECKS } from "../../app/src/pages/judge-lab/check-il.js";
import { rollingRun } from "../../app/src/pages/rolling-entry/rolling-run.js";
import { POOL } from "../unit/registry/fixture.js";
import { authorizedGate } from "../unit/registry/gate.js";
import { CONTEXT, TARGETS } from "../unit/app/judge-lab/fixture.js";
import { ATTACKS, PARAMS, evidenceFor, gateFor, paramsFor } from "./stage-c-attacks.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { SimParams } from "../../core/types/sim-params.js";
import type { Snapshot } from "../../core/types/snapshot.js";

/**
 * The Stage C surface battery: every production entry point, against every attack.
 *
 * ## The question this file asks
 *
 * `stage-c-gate.test.ts` proves the gate refuses. This file proves the *surfaces* ask it.
 * That is a separate claim, and the only one that matters to a reader: a classifier that
 * refuses correctly is no protection if a page can call the engine without consulting it.
 *
 * So each production `simulate()` caller and each receipt-minting path is driven with the
 * same attack matrix, and each must refuse.
 *
 * ## How "the engine never ran" is proved
 *
 * A refusal that happened *after* `simulate` would still be a refusal, and an assertion
 * about the rule id would still pass. The distinguishing case is a request the engine
 * would *also* reject: `lookbackDays: 730` against a 216-candle snapshot makes
 * `sliceWindow` throw `RangeError`. Paired with a refused gate, the error must name the
 * registry rather than the window — which is only possible if the gate ran first. The
 * reverse pair (granted gate, same window) shows the engine error really is reachable, so
 * the first result is not vacuous.
 *
 * ## Why the panels inherit a gate rather than obtaining one
 *
 * `compareVenues` and `computeResolutionGap` are views of a run that already happened.
 * They take the reference run's gate (Phase 3.12 §7.7) instead of classifying again: a
 * second classification could disagree with the first, and the panel would then be
 * comparing arms measured under two different decisions. The tests below pass the gate of
 * the same run the reference output was built from.
 */

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;
const DATE = "2026-12-02";
const NOW = "2026-12-03T00:00:00.000Z";

/** The committed Raydium snapshot, read once. */
function snapshotOf(pool = POOL, date = DATE): Snapshot {
  return readSnapshot(DATA_DIR, pool, date);
}

/** The deps `runSimulation` needs, with the evidence an attack supplies. */
function depsFor(readEvidence: () => ReturnType<typeof evidenceFor>, asOf = NOW) {
  return {
    readSnapshot: (pool: string, date: string) => snapshotOf(pool, date),
    hasher: sha256,
    now: () => asOf,
    newId: () => "stage-c",
    engineVersion: CONFIG.version,
    config: CONFIG,
    readEvidence,
  };
}

/**
 * The attacks `runSimulation` can be handed, and why the others cannot.
 *
 * `runSimulation` takes a pool, a date and params. It reads the snapshot type **from the
 * committed file** and the pool from the request, so two families of attack have no
 * request field to arrive through:
 *
 * - a forged `snapshot.pool.type` is caught by the snapshot's own hash before the gate
 *   (`assertSnapshot` runs first), which is asserted separately below;
 * - a pool with no committed snapshot is refused by the reader, before the gate.
 *
 * Both are real refusals, just not *gate* refusals, and folding them into a loop that
 * asserts `SimulationRefused` would make the loop claim something untrue. The gate-level
 * behaviour of those two rules is asserted in `stage-c-gate.test.ts`, where `snapshotType`
 * and `pool` are direct inputs.
 */
function requestAttacks() {
  return ATTACKS.filter(
    (attack) => attack.over?.snapshotType === undefined && attack.over?.pool === undefined,
  );
}

/** The `SimulateInput` a panel's reference arm is built from. */
function referenceInput(params: SimParams) {
  const snapshot = snapshotOf();

  return {
    snapshot,
    params,
    output: simulate({
      pool: snapshot.pool,
      candles: snapshot.series.day,
      params,
      config: CONFIG,
      now: NOW,
      resultId: "stage-c-reference",
    }),
  };
}

describe("runSimulation, the primary issuance site", () => {
  for (const attack of requestAttacks()) {
    it(`refuses with ${attack.expected}: ${attack.name}`, async () => {
      // `asOf` moves with the attack when the attack is about freshness, because
      // `runSimulation` reads the clock from `deps.now()` and never from the request.
      const outcome = await runSimulation(
        depsFor(() => evidenceFor(attack), attack.over?.asOf ?? NOW),
        { pool: POOL, date: DATE, params: paramsFor(attack) },
      ).catch((caught: unknown) => caught);

      expect(outcome).toBeInstanceOf(SimulationRefused);
      expect((outcome as SimulationRefused).rule).toBe(attack.expected);
      expect(outcome).not.toHaveProperty("receipt");
    });
  }

  it("refuses before the engine, when the engine would also have thrown", async () => {
    // `lookbackDays: 730` against 216 candles throws from `sliceWindow`. The refusal must
    // name the registry, which proves the gate ran first.
    const outcome = await runSimulation(depsFor(() => ({ registry: null, artifacts: {} })), {
      pool: POOL,
      date: DATE,
      params: { ...PARAMS, lookbackDays: 730 },
    }).catch((caught: unknown) => caught);

    expect(outcome).toBeInstanceOf(SimulationRefused);
    expect((outcome as SimulationRefused).message).toContain("registry-malformed");
    expect((outcome as SimulationRefused).message).not.toContain("candles");
  });

  it("shows the same window really does throw once a gate is granted", async () => {
    // The positive control for the case above: without it, the assertion could be
    // satisfied by an engine that never threw at all.
    const fixture = gateFor({
      name: "baseline",
      expected: "granted",
      over: { params: PARAMS },
    });

    expect(fixture.ok).toBe(true);

    const outcome = await runSimulation(
      depsFor(() => evidenceFor({ name: "baseline", expected: "granted" })),
      { pool: POOL, date: DATE, params: { ...PARAMS, lookbackDays: 730 } },
    ).catch((caught: unknown) => caught);

    expect(outcome).toBeInstanceOf(RangeError);
    expect((outcome as Error).message).toContain("candles");
  });

  it("refuses a forged snapshot type before the gate, on the snapshot's own hash", async () => {
    // The snapshot type is read from the committed file, so the only way to forge it is to
    // edit the file — which breaks its `canonicalHash`. That check runs first, and this
    // case pins the order: a tampered snapshot is refused for being tampered with, not for
    // whatever its new type would have classified as.
    const forged = { ...snapshotOf(), pool: { ...snapshotOf().pool, type: "cp" as const } };

    const outcome = await runSimulation(
      {
        ...depsFor(() => evidenceFor({ name: "baseline", expected: "granted" })),
        readSnapshot: () => forged,
      },
      { pool: POOL, date: DATE, params: PARAMS },
    ).catch((caught: unknown) => caught);

    expect(outcome).toBeInstanceOf(Error);
    expect(outcome).not.toBeInstanceOf(SimulationRefused);
    expect((outcome as Error).message).toContain("failed its own hash");
  });

  it("refuses a pool with no committed snapshot before the gate", async () => {
    // The reader throws, which is the honest answer: there is nothing to classify, and a
    // gate refusal would imply a registry lookup happened for a pool with no file.
    const outcome = await runSimulation(
      depsFor(() => evidenceFor({ name: "baseline", expected: "granted" })),
      { pool: "So11111111111111111111111111111111111111112", date: DATE, params: PARAMS },
    ).catch((caught: unknown) => caught);

    expect(outcome).toBeInstanceOf(Error);
    expect((outcome as Error).message.length).toBeGreaterThan(0);
  });
});

describe("compareVenues, the venue panel", () => {
  it("refuses a gate that did not authorize the reference run", () => {
    const params = PARAMS;
    const reference = referenceInput(params);

    expect(() =>
      compareVenues({
        reference,
        catalogue: [reference.snapshot],
        config: CONFIG,
        now: NOW,
        gate: gateFor({ name: "stale", expected: "R38", over: { asOf: "2027-06-01T00:00:00Z" } }),
      }),
    ).toThrow(RunRefused);
  });

  it("carries the classifier's own rule rather than a generic refusal", () => {
    const reference = referenceInput(PARAMS);
    const caught = (() => {
      try {
        compareVenues({
          reference,
          catalogue: [reference.snapshot],
          config: CONFIG,
          now: NOW,
          gate: gateFor({ name: "no registry", expected: "R01", evidence: { registry: null, artifacts: {} } }),
        });

        return null;
      } catch (error) {
        return error as RunRefused;
      }
    })();

    expect(caught).toBeInstanceOf(RunRefused);
    expect(caught?.rule).toBe("R01");
    expect(caught?.message).toContain("registry-malformed");
  });
});

describe("computeResolutionGap, the resolution panel", () => {
  it("refuses a refused gate before either arm runs", () => {
    const snapshot = snapshotOf();
    const gate = gateFor({ name: "pool absent", expected: "R04", over: { pool: "unknown" } });

    expect(gate.ok).toBe(false);

    const outcome = (() => {
      try {
        return computeResolutionGap({
          snapshot,
          params: PARAMS,
          config: CONFIG,
          now: NOW,
          gate,
        });
      } catch (error) {
        return error as RunRefused;
      }
    })();

    expect(outcome).toBeInstanceOf(RunRefused);
    expect((outcome as RunRefused).rule).toBe("R04");
  });
});

describe("computeOutcomes, the rolling distribution", () => {
  it("throws before enumerating a single window", () => {
    const snapshot = snapshotOf();
    const gate = gateFor({ name: "no registry", expected: "R01", evidence: { registry: null, artifacts: {} } });

    expect(() =>
      computeOutcomes(
        {
          pool: snapshot.pool,
          candles: snapshot.series.day,
          params: PARAMS,
          config: CONFIG,
          now: NOW,
          resultId: "stage-c-rolling",
        },
        [snapshot.series.day[0]![0]],
        30,
        gate,
      ),
    ).toThrow(RunRefused);
  });

  it("refuses before the horizon is validated, so the gate is not conditional", () => {
    // `horizonDays: 0` is a caller mistake that throws from `assertHorizonDays`. If the
    // gate ran second, this would throw the horizon error and the gate would look met.
    const snapshot = snapshotOf();
    const gate = gateFor({ name: "no registry", expected: "R01", evidence: { registry: null, artifacts: {} } });

    expect(() =>
      computeOutcomes(
        {
          pool: snapshot.pool,
          candles: snapshot.series.day,
          params: PARAMS,
          config: CONFIG,
          now: NOW,
          resultId: "stage-c-rolling",
        },
        [],
        0,
        gate,
      ),
    ).toThrow(RunRefused);
  });
});

describe("stabilityRowAt, the Stability grid", () => {
  it("throws before the first window is simulated", () => {
    const snapshot = snapshotOf();

    expect(() =>
      stabilityRowAt(
        {
          gate: gateFor({ name: "no registry", expected: "R01", evidence: { registry: null, artifacts: {} } }),
          base: {
            pool: snapshot.pool,
            candles: snapshot.series.day,
            params: PARAMS,
            config: CONFIG,
            now: NOW,
            resultId: "stage-c-stability",
          },
          candles: snapshot.series.day,
          params: PARAMS,
          config: CONFIG,
        },
        10,
      ),
    ).toThrow(RunRefused);
  });
});

describe("rollingRun, the Rolling card", () => {
  it("returns a refusal rather than throwing, and produces no distribution", () => {
    const snapshot = snapshotOf();
    const gate = gateFor({ name: "no registry", expected: "R01", evidence: { registry: null, artifacts: {} } });
    const result = rollingRun({
      pool: snapshot.pool,
      candles: snapshot.series.day,
      params: PARAMS,
      config: CONFIG,
      gate,
    });

    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("distribution");
    expect(result.ok ? "" : result.reason).toContain("R01");
  });
});

describe("the judge lab's six rows", () => {
  /** The context the product ships: every target's gate refused with R01. */
  const refused = CONTEXT;

  it("keeps the two IL rows green, because they need no authorization", async () => {
    // The IL rows are pure functions of the snapshot's own price series — no engine, no
    // receipt, no mechanism. Refusing them would be a false refusal, and a lab where
    // every row is red would hide which rows actually depend on a classification.
    const outcomes = await Promise.all(IL_CHECKS.map((check) => check.run(refused)));

    for (const outcome of outcomes) expect(outcome.passed).toBe(true);
  });

  it("refuses every row that needs the engine or issues a receipt", async () => {
    // Named rather than filtered: these are the two rows that call `simulate` or mint.
    // `fee-zero-out-of-range` is fee arithmetic on the snapshot's own rows and needs no
    // authorization, so folding it in would assert a refusal that should not happen.
    const engineRows = [
      FEE_CHECKS.find((check) => check.id === "costs-flip-sign"),
      HASH_CHECKS.find((check) => check.id === "recompute-hash"),
    ];

    for (const check of engineRows) {
      const outcome = await check!.run(refused);

      expect(outcome.passed, `${check!.id} ran without an authorization`).toBe(false);
      expect(outcome.actual).toBe("—");
    }
  });

  it("keeps the fee row that runs no engine green, so a refusal is not blanket", async () => {
    const check = FEE_CHECKS.find((candidate) => candidate.id === "fee-zero-out-of-range");
    const outcome = await check!.run(refused);

    expect(outcome.passed).toBe(true);
  });

  it("still passes the snapshot-hash row, which reads a file and runs no engine", async () => {
    const check = HASH_CHECKS.find((candidate) => candidate.id === "snapshot-hash");
    const outcome = await check!.run(refused);

    expect(outcome.passed).toBe(true);
  });

  it("names the rule that stopped the receipt row, and mints nothing", async () => {
    const check = HASH_CHECKS.find((candidate) => candidate.id === "recompute-hash");
    const outcome = await check!.run(refused);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
    expect(outcome.detail).toContain("R01");
    expect(outcome.detail).toContain("No receipt is minted");
  });

  it("skips a refused pool rather than reporting a flip on it", async () => {
    // The fee rows skip a pool whose gate refused and report the rule if every pool did.
    // A row that reported a flip would be a number from an unauthorized run.
    const check = FEE_CHECKS.find((candidate) => candidate.id === "costs-flip-sign");
    const outcome = await check!.run(refused);

    expect(outcome.passed).toBe(false);
    expect(outcome.detail).toContain("R01");
  });

  it("pairs every target with its own gate, so one grant cannot cover another pool", () => {
    // The gate is per target. A context where one target is granted must not grant the
    // others, which is the side door §7.7 closes.
    const [first, ...rest] = TARGETS;

    expect(first?.gate.ok).toBe(false);
    for (const target of rest) expect(target.gate.ok).toBe(false);
    expect(rest.every((target) => target.gate !== first?.gate)).toBe(true);
  });
});

describe("the authorized path still works, so the refusals are not vacuous", () => {
  it("issues a receipt from the primary site when the evidence is coherent", async () => {
    const outcome = await runSimulation(
      depsFor(() => evidenceFor({ name: "baseline", expected: "granted" })),
      { pool: POOL, date: DATE, params: PARAMS },
    );

    expect(outcome.receipt.schema).toBe("receipt/v2");
    expect(outcome.receipt.authorization.family).toBe("clmm");
    expect(outcome.receipt.resultHash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("lets the stability row run once a gate is granted", () => {
    const snapshot = snapshotOf();
    const gate = authorizedGate({ params: PARAMS });
    const row = stabilityRowAt(
      {
        gate,
        base: {
          pool: snapshot.pool,
          candles: snapshot.series.day,
          params: PARAMS,
          config: CONFIG,
          now: NOW,
          resultId: "stage-c-stability",
        },
        candles: snapshot.series.day,
        params: PARAMS,
        config: CONFIG,
      },
      10,
    );

    expect(row.cells.length).toBeGreaterThan(0);
  });

  it("lets the rolling card produce a distribution once a gate is granted", () => {
    const snapshot = snapshotOf();
    const result = rollingRun({
      pool: snapshot.pool,
      candles: snapshot.series.day,
      params: PARAMS,
      config: CONFIG,
      gate: authorizedGate({ params: PARAMS }),
    });

    expect(result.ok).toBe(true);
    expect(result).toHaveProperty("distribution");
  });
});
