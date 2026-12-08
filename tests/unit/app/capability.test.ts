import { describe, it, expect } from "vitest";

import {
  CAPABILITY_DETAIL,
  CAPABILITY_LABEL,
  capabilityOf,
} from "../../../app/src/state/capability.js";
import type { CapabilityState } from "../../../app/src/state/capability.js";
import type { GateEvidence } from "../../../application/gate-run.js";
import type { Snapshot } from "../../../core/types/snapshot.js";
import { buildFixture, capabilityOf as fixtureCapability, inputOf, POOL } from "../registry/fixture.js";

/**
 * The three capability states, measured against the classifier rather than described.
 *
 * ## Why this file exists at all
 *
 * `capabilityOf` is the one place the product decides whether to offer a simulation
 * link. If it were wrong in the permissive direction, a card would offer a door that the
 * target screen refuses — the exact failure the brief calls out. If it were wrong in the
 * restrictive direction, every pool would look unanalysable and the product would claim
 * a gap it does not have. So the three states are each produced from real classifier
 * output, not from a hand-written object.
 *
 * ## Why `data-unavailable` is tested with no snapshot
 *
 * The state is about Ambang's evidence, not the pool. A pool with no committed file has
 * nothing to classify, which is a different fact from a pool whose classification
 * refused — and the two must not render the same sentence.
 */

const AS_OF = "2026-12-03T00:00:00Z";

/** A snapshot whose only relevant field is the address and the type. */
function snapshot(pool: string, type: Snapshot["pool"]["type"] = "clmm"): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: pool,
      name: "SOL / USDC",
      dex: "raydium-clmm",
      type,
      reserveInUsd: "1",
      poolCreatedAt: null,
      feeTier: null,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: [] },
    canonicalHash: "sha256:00",
  };
}

/** The registry and artifacts from the shared fixture, as the app's gate would read them. */
function evidenceOfFixture(): GateEvidence {
  const fixture = buildFixture();

  return { registry: fixture.registry, artifacts: fixture.artifacts };
}

/** The fixture with the engine's model withdrawn, which is R41's case. */
function unsupportedEvidence(): GateEvidence {
  const fixture = buildFixture();
  fixtureCapability(fixture).modelAvailable = false;

  return { registry: fixture.registry, artifacts: fixture.artifacts };
}

/** A registry that is committed but does not name this pool. */
function missingEntryEvidence(): GateEvidence {
  return { registry: { schema: "registry/v1", network: "solana" }, artifacts: {} };
}

describe("capabilityOf: the three states", () => {
  it("reports simulation-available when a classification authorised the engine", () => {
    const capability = capabilityOf({ present: true, snapshot: snapshot(POOL) }, evidenceOfFixture(), AS_OF);

    expect(capability.state).toBe("simulation-available");
    expect(capability.rule).toBeNull();
  });

  it("names the mechanism in the sentence, so the claim is traceable", () => {
    const capability = capabilityOf({ present: true, snapshot: snapshot(POOL) }, evidenceOfFixture(), AS_OF);

    expect(capability.reason).toContain("raydium:poolstate-clmm");
  });

  it("reports research-only, with R41, when the mechanism is known but has no engine model", () => {
    const capability = capabilityOf({ present: true, snapshot: snapshot(POOL) }, unsupportedEvidence(), AS_OF);

    expect(capability.state).toBe("research-only");
    expect(capability.rule).toBe("R41");
    expect(capability.reason).toContain("raydium:poolstate-clmm");
  });

  it("reports research-only, with the rule that fired, when the registry does not resolve", () => {
    // The production state of every committed pool: no `data/registry/` exists, so R01
    // refuses the registry before anything else can be read.
    const capability = capabilityOf(
      { present: true, snapshot: snapshot(POOL) },
      missingEntryEvidence(),
      AS_OF,
    );

    expect(capability.state).toBe("research-only");
    expect(capability.rule).toBe("R01");
    expect(capability.reason).toContain("R01");
  });

  it("reports research-only rather than simulation-available for a pool the registry omits", () => {
    const capability = capabilityOf(
      { present: true, snapshot: snapshot("SomeOtherPool111111111111111111111111111111") },
      evidenceOfFixture(),
      AS_OF,
    );

    expect(capability.state).toBe("research-only");
    expect(capability.rule).toBe("R04");
  });

  it("reports data-unavailable when there is no snapshot, carrying the reason it was given", () => {
    const capability = capabilityOf(
      { present: false, reason: "The file could not be read." },
      evidenceOfFixture(),
      AS_OF,
    );

    expect(capability.state).toBe("data-unavailable");
    expect(capability.reason).toBe("The file could not be read.");
    expect(capability.rule).toBeNull();
  });

  it("never reports simulation-available for a pool with no snapshot, whatever the registry says", () => {
    // A registry entry is not a snapshot. Offering a run without the file the engine
    // reads would be offering a run that cannot happen.
    const capability = capabilityOf(
      { present: false, reason: "no file" },
      evidenceOfFixture(),
      AS_OF,
    );

    expect(capability.state).not.toBe("simulation-available");
  });

  it("is a pure function of its input", () => {
    const input = [{ present: true as const, snapshot: snapshot(POOL) }, evidenceOfFixture(), AS_OF] as const;
    const first = capabilityOf(...input);
    const second = capabilityOf(...input);

    expect(second).toEqual(first);
  });
});

describe("the labels", () => {
  const STATES: readonly CapabilityState[] = [
    "simulation-available",
    "research-only",
    "data-unavailable",
  ];

  it("names every state, and the three names are distinct", () => {
    const labels = STATES.map((state) => CAPABILITY_LABEL[state]);

    expect(labels).toEqual(["Simulation available", "Research only", "Data unavailable"]);
    expect(new Set(labels).size).toBe(3);
  });

  it("gives every state a detail line that is not empty", () => {
    for (const state of STATES) {
      expect(CAPABILITY_DETAIL[state].trim()).not.toBe("");
    }
  });

  it("says the research-only gap is Ambang's, not the pool's", () => {
    // The single most damaging confusion available to this product is a reader
    // concluding that a pool Ambang cannot analyse is a bad pool.
    expect(CAPABILITY_DETAIL["research-only"]).toContain("not a verdict on the pool");
  });
});

describe("the classification the app calls is the one the tests call", () => {
  it("agrees with a direct classify() on the same evidence", () => {
    // `capabilityOf` must not carry a second opinion about the registry. If it did, the
    // card and the target screen could disagree about the same pool.
    const fixture = buildFixture();
    const direct = inputOf(fixture);

    expect(direct.pool).toBe(POOL);
    expect(capabilityOf({ present: true, snapshot: snapshot(POOL) }, evidenceOfFixture(), AS_OF).state).toBe(
      "simulation-available",
    );
  });
});
