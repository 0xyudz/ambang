import { describe, expect, it } from "vitest";

import {
  feeAuditLines,
  feeAuditUnavailableLine,
  feeGapLine,
  feeGapVerdictLine,
  tapeCoverageLine,
} from "../../../core/format/fee-audit-copy.js";
import type { FeeAudit, FeeAuditOutcome } from "../../../core/types/fee-audit.js";

/**
 * The fee audit's sentences.
 *
 * ## The four findings these tests pin, all measured
 *
 *   - **Orca ±30%**: `$15.39` estimated, `$5.49` measured — the model overcharged
 *     2.8x because the candle-span overlap credited more time in range than the tape
 *     supports.
 *   - **Orca ±1%**: both `$0.00`. The band sits above where the day traded, so the
 *     two agree and the panel must say so rather than report a finding.
 *   - **PancakeSwap ±1%**: `$0.78` against `$1.05` — the model undercharged 35%.
 *   - **PancakeSwap ±10%**: `$1.14` against `$1.14`. A band containing the whole
 *     candle makes the fraction exactly 1, and the model is right.
 *
 * ## The rule the last test enforces
 *
 * Every measured figure is a lower bound when the tape is a prefix, so the copy has
 * to say "at least". A sentence that printed a floor as exact would be the same
 * overclaim the model makes, only in the other direction.
 */

function audit(overrides: Partial<FeeAudit> = {}): FeeAudit {
  return {
    kind: "audit",
    gap: {
      estimatedUsd: 15.3942,
      measuredUsd: 5.4947,
      gapUsd: -9.8995,
      ratio: 0.3569,
      complete: false,
    },
    measured: {
      volumeInBandUsd: 39_055_198,
      volumeInBandShare: 0.2555,
      feeUsd: 5.4947,
      candleVolumeUsd: 220_380_839,
      coverage: 0.6937,
      complete: false,
    },
    lower: 66.9148,
    upper: 124.2704,
    day: "2026-12-03",
    ...overrides,
  };
}

/** The measured Orca ±1% case: the band is above where the day traded. */
function emptyBand(): FeeAudit {
  return audit({
    gap: { estimatedUsd: 0, measuredUsd: 0, gapUsd: 0, ratio: null, complete: false },
    measured: {
      volumeInBandUsd: 0,
      volumeInBandShare: 0,
      feeUsd: 0,
      candleVolumeUsd: 220_380_839,
      coverage: 0.6937,
      complete: false,
    },
    lower: 86.0333,
    upper: 105.1518,
  });
}

/** The measured PancakeSwap ±10% case: the model is right. */
function agreement(): FeeAudit {
  return audit({
    gap: {
      estimatedUsd: 1.1438,
      measuredUsd: 1.1442,
      gapUsd: 0.0004,
      ratio: 1.0004,
      complete: true,
    },
    measured: {
      volumeInBandUsd: 1_006_864,
      volumeInBandShare: 1,
      feeUsd: 1.1442,
      candleVolumeUsd: 1_006_495,
      coverage: 1.0004,
      complete: true,
    },
    lower: 0.8953,
    upper: 1.0943,
  });
}

describe("feeGapLine", () => {
  it("prints the model's figure first, because that is the number the card showed", () => {
    const line = feeGapLine(audit());

    expect(line).toContain("the model charged $15.39");
    expect(line.indexOf("$15.39")).toBeLessThan(line.indexOf("$5.49"));
  });

  it("says the measured fee is a floor when the tape is a prefix", () => {
    // The Orca tape covers 69% of the day, so every figure from it is a lower bound.
    expect(feeGapLine(audit())).toContain("at least $5.49");
  });

  it("prints the measured fee as exact when the tape is complete", () => {
    expect(feeGapLine(agreement())).not.toContain("at least");
  });

  it("says the two agree when neither the band nor the model had anything", () => {
    // A band above where the price traded earns nothing, and the model charged
    // nothing for it. That is agreement, not a missed day.
    const line = feeGapLine(emptyBand());

    expect(line).toContain("the trade tape agrees");
    expect(line).toContain("no recorded volume traded inside this band");
  });

  it("says the model charged nothing for volume that traded, when that is what happened", () => {
    // The other null-ratio case: volume traded in the band and the model saw none of
    // it. Distinct from the empty band, and the copy must not conflate them.
    const missed = audit({
      gap: { estimatedUsd: 0, measuredUsd: 0.3896, gapUsd: 0.3896, ratio: null, complete: false },
      measured: {
        volumeInBandUsd: 2_769_471,
        volumeInBandShare: 0.0181,
        feeUsd: 0.3896,
        candleVolumeUsd: 220_380_839,
        coverage: 0.6937,
        complete: false,
      },
    });

    expect(feeGapLine(missed)).toContain("the candle's span never overlapped it");
    expect(feeGapLine(missed)).toContain("$2.8 M of volume traded inside the band");
  });

  it("expresses a non-zero estimate as a ratio of the model's figure", () => {
    expect(feeGapLine(audit())).toContain("0.36x the model's figure");
  });
});

describe("feeGapVerdictLine", () => {
  it("says the model overcharged when the tape measured less", () => {
    expect(feeGapVerdictLine(audit())).toContain("overcharged");
  });

  it("says the model undercharged when the tape measured more", () => {
    const under = audit({
      gap: { estimatedUsd: 0.777, measuredUsd: 1.0481, gapUsd: 0.2711, ratio: 1.3489, complete: true },
    });

    expect(feeGapVerdictLine(under)).toContain("undercharged");
  });

  it("says the model undercharged when it charged nothing for volume that traded", () => {
    const missed = audit({
      gap: { estimatedUsd: 0, measuredUsd: 0.3896, gapUsd: 0.3896, ratio: null, complete: false },
    });

    expect(feeGapVerdictLine(missed)).toContain("undercharged");
  });

  it("reports an empty band as agreement rather than as a missed day", () => {
    const line = feeGapVerdictLine(emptyBand());

    expect(line).toContain("the two agree");
    expect(line).toContain("the band was empty");
    expect(line).not.toContain("undercharged");
  });

  it("reports agreement as a result rather than as no finding", () => {
    // PancakeSwap is the case where the model is right. Saying "no discrepancy"
    // would hide that the audit ran and agreed.
    const line = feeGapVerdictLine(agreement());

    expect(line).toContain("the two agree");
    expect(line).toContain("0.5%");
  });
});

describe("tapeCoverageLine", () => {
  it("discloses how much of the day the tape saw", () => {
    expect(tapeCoverageLine(audit())).toContain("69.4%");
  });

  it("says a prefix tape makes the measured fee a floor", () => {
    const line = tapeCoverageLine(audit());

    expect(line).toContain("a floor, not a total");
    expect(line).toContain("quota");
  });

  it("says a complete tape is a measurement rather than a floor", () => {
    expect(tapeCoverageLine(agreement())).toContain("a measurement rather than a floor");
  });

  it("names the band the two fees describe", () => {
    const line = tapeCoverageLine(audit());

    expect(line).toContain("±30%");
    expect(line).toContain("$66.91");
    expect(line).toContain("$124.27");
  });
});

describe("the unavailable states", () => {
  it("says no tape was recorded rather than showing nothing", () => {
    const line = feeAuditUnavailableLine("no-tape");

    expect(line).toContain("no trade tape is recorded");
    expect(line).toContain("nothing here has checked it against actual trades");
  });

  it("calls a band narrower than one bucket a resolution limit, not a finding of zero", () => {
    // The tape cannot resolve a band narrower than a bucket, so a zero there would
    // be a claim the recording cannot support.
    const line = feeAuditUnavailableLine("no-volume-in-band");

    expect(line).toContain("narrower than a single price bucket");
    expect(line).toContain("not a finding that the band earned nothing");
  });

  it("says the share could not be derived when the TVL is unusable", () => {
    expect(feeAuditUnavailableLine("no-share")).toContain("could not be derived");
  });

  it("returns exactly one line for an unavailable outcome", () => {
    const outcome: FeeAuditOutcome = { kind: "unavailable", reason: "no-tape" };

    expect(feeAuditLines(outcome)).toHaveLength(1);
  });
});

describe("feeAuditLines", () => {
  it("puts the two fees first, then the direction, then the coverage", () => {
    const lines = feeAuditLines(audit());

    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("the model charged");
    expect(lines[1]).toContain("overcharged");
    expect(lines[2]).toContain("of the day's candle volume");
  });

  it("never presents the measured figure as exact when the tape is partial", () => {
    // The guard on the overclaim this feature could make. Every figure derived from
    // a prefix must be hedged, and the word doing that work is "at least".
    expect(feeAuditLines(audit())[0]).toContain("at least");
  });

  it("keeps its subject on the fee and the tape, never on the position", () => {
    // The one-question contract: a verdict is about the range. This panel reports
    // what a number was worth, so it must not borrow the language of a verdict.
    for (const line of feeAuditLines(audit())) {
      expect(line).not.toMatch(/your range is|this range is|the range is (good|bad)/i);
    }
  });

  it("gives no advice", () => {
    for (const line of feeAuditLines(audit())) {
      expect(line).not.toMatch(/\bshould\b|\bchoose\b|\bpick\b|\brecommend/i);
    }
  });
});
