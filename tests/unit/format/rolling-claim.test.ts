import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { ROLLING_DISCLAIMER, rollingFinding } from "../../../core/format/rolling-claim.js";
import { parseConfig } from "../../../config/parse-config.js";
import { computeOutcomes } from "../../../core/engine/rolling/outcomes.js";
import { enumerateEntryDates } from "../../../core/engine/rolling/entry-dates.js";
import { authorizedGate } from "../registry/gate.js";
import type { EntryFailure, EntryOutcome } from "../../../core/engine/rolling/outcomes.js";
import type { AmbangConfig } from "../../../core/types/config.js";

/**
 * The rolling screen's sentences are counts, and a count is the easiest thing in
 * the product to fake.
 *
 * "Entering on 124 of 187 dates produced a positive net" is a claim about the
 * committed snapshot, so it is asserted against a real `computeOutcomes` run rather
 * than against a literal. The synthetic cases below cover the branches that data
 * does not happen to exercise — a total loss, a failed window — because those are
 * exactly the sentences nobody sees during development.
 *
 * ## Why the measured run is gated
 *
 * `computeOutcomes` calls `requireRun` before it resolves a single entry date, so the
 * real run below cannot be reached without a gate. The gate comes from
 * `authorizedGate()`, which computes it through the real `gateRun` over the synthetic
 * registry in `tests/unit/registry/fixture.ts` — not a hand-written authorization, and
 * not a claim about the committed pool. `data/registry/` remains absent and every
 * committed pool is still `unresolved` in production.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

function outcome(netUsd: number, entryTs = 0): EntryOutcome {
  return { entryTs, netUsd, netPct: netUsd / 1000, exitCount: 1, timeInRange: 0.5 };
}

function failure(entryTs = 0, reason = "simulate: no window."): EntryFailure {
  return { entryTs, reason };
}

describe("the measured distribution on the committed Raydium snapshot", () => {
  const snapshot = JSON.parse(readFileSync(`data/snapshots/${RAYDIUM}/2026-12-02.json`, "utf8"));
  const params = {
    size: 1000,
    widthPct: 10,
    lookbackDays: 90,
    model: "clmm" as const,
    includeCosts: true,
    gasUsd: CONFIG.costs.gasUsd,
    swappedFraction: 0.5,
    feeTier: 0.0025,
  };
  const horizonDays = CONFIG.rolling.horizonDays;
  const entryDates = enumerateEntryDates(
    snapshot.series.day,
    horizonDays,
    CONFIG.rolling.minEntryDates,
  );
  const { outcomes, failures } = computeOutcomes(
    {
      pool: snapshot.pool,
      candles: snapshot.series.day,
      params,
      config: CONFIG,
      now: "2026-12-03T00:00:00.000Z",
      resultId: "rolling-claim-test",
    },
    entryDates,
    horizonDays,
    authorizedGate({ params }),
  );
  const finding = rollingFinding({ outcomes, failures });

  it("reports the win count it actually counted, out of the dates it actually ran", () => {
    expect(outcomes.length).toBe(187);
    expect(failures.length).toBe(0);
    expect(finding.wins).toBe("Entering on 124 of 187 dates produced a positive net.");
  });

  it("agrees with the summary's win rate, which is the same count as a fraction", () => {
    // The win rate is `count(netUsd > 0) / count`, so multiplying back must land on
    // the integer in the sentence. If the two ever disagreed, the screen would show
    // a percentage and a count that contradict each other.
    const wins = outcomes.filter((one) => one.netUsd > 0).length;

    expect(wins / outcomes.length).toBeCloseTo(0.6631016042780749, 12);
    expect(finding.wins).toContain(`${wins} of ${outcomes.length}`);
  });

  it("says every date could be simulated when none failed", () => {
    expect(finding.failures).toBe("Every one of the 187 entry dates could be simulated.");
  });

  it("says nothing about a total loss, because the data contains wins", () => {
    expect(finding.allNegative).toBeNull();
  });
});

describe("winsSentence", () => {
  it("counts strictly positive outcomes, so a break-even entry is not a win", () => {
    const finding = rollingFinding({
      outcomes: [outcome(10), outcome(0), outcome(-10), outcome(0.01)],
      failures: [],
    });

    expect(finding.wins).toBe("Entering on 2 of 4 dates produced a positive net.");
  });

  it("is null when nothing was measured, because 0 of 0 is not a result", () => {
    const finding = rollingFinding({ outcomes: [], failures: [failure()] });

    expect(finding.wins).toBeNull();
  });

  it("reports zero wins when every entry lost", () => {
    const finding = rollingFinding({ outcomes: [outcome(-1), outcome(-2)], failures: [] });

    expect(finding.wins).toBe("Entering on 0 of 2 dates produced a positive net.");
  });
});

describe("failuresSentence", () => {
  it("names the failed count, the total, and the first reason", () => {
    // The total is the measurable windows plus the failures. Reporting only the
    // measurable count would hide that three windows were skipped.
    const finding = rollingFinding({
      outcomes: [outcome(1), outcome(2)],
      failures: [failure(1, "simulate: the window is empty."), failure(2), failure(3)],
    });

    expect(finding.failures).toContain("3 of 5 entry dates could not be simulated.");
    expect(finding.failures).toContain("simulate: the window is empty.");
  });

  it("names only the first reason, because one reason per failure is noise", () => {
    const finding = rollingFinding({
      outcomes: [outcome(1)],
      failures: [failure(1, "first reason"), failure(2, "second reason")],
    });

    expect(finding.failures).toContain("first reason");
    expect(finding.failures).not.toContain("second reason");
  });

  it("says none failed rather than staying silent", () => {
    const finding = rollingFinding({ outcomes: [outcome(1)], failures: [] });

    expect(finding.failures).toBe("Every one of the 1 entry dates could be simulated.");
  });
});

describe("allNegativeSentence", () => {
  it("is stated plainly when every measured entry lost money", () => {
    const finding = rollingFinding({
      outcomes: [outcome(-1), outcome(-20)],
      failures: [],
    });

    expect(finding.allNegative).toBe("Every one of the 2 simulated entries lost money.");
  });

  it("is absent when a single entry broke even, because that is not a loss", () => {
    // `netUsd < 0` is the rule, matching the win count's `> 0`. A zero outcome is
    // neither, and calling it a loss would overstate the bad case.
    const finding = rollingFinding({ outcomes: [outcome(-1), outcome(0)], failures: [] });

    expect(finding.allNegative).toBeNull();
  });

  it("is absent when nothing was measured, so an empty run cannot claim a loss", () => {
    const finding = rollingFinding({ outcomes: [], failures: [failure()] });

    expect(finding.allNegative).toBeNull();
  });
});

describe("ROLLING_DISCLAIMER", () => {
  it("says what the distribution is not, and what it is", () => {
    expect(ROLLING_DISCLAIMER).toContain("not a backtest of a strategy");
    expect(ROLLING_DISCLAIMER).toContain("one fixed range");
  });

  it("names the entry-date spread rather than a single run", () => {
    expect(ROLLING_DISCLAIMER).toContain("every date the snapshot can support");
  });
});
