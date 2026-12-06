import { describe, expect, it } from "vitest";

import { feeAuditPanel } from "../../../../app/src/pages/result/fee-audit-lines.js";
import type { FeeAuditState } from "../../../../app/src/pages/result/useFeeAudit.js";
import type { FeeAudit, FeeAuditOutcome } from "../../../../core/types/fee-audit.js";

/**
 * The fee audit panel's lines, as data.
 *
 * ## Why the three load states are asserted separately
 *
 * A panel that renders nothing while loading and a panel that measured and found
 * nothing look identical on screen, and the second is a finding this product must not
 * appear to make by accident. So loading, error and "ready but unavailable" each get
 * their own sentence and their own kind, and these tests pin that they differ.
 *
 * ## Why the unavailable state is styled as a gap
 *
 * Every sentence in `UNAVAILABLE_CLAIM` begins "Not measured:", so colouring it like a
 * result would undercut the sentence. The panel's `kind` carries that distinction to
 * the component, which is why it is asserted here rather than left to CSS.
 */

function audit(overrides: Partial<FeeAudit> = {}): FeeAudit {
  return {
    kind: "audit",
    gap: {
      estimatedUsd: 15.3942,
      measuredUsd: 10.9869,
      gapUsd: -4.4073,
      ratio: 0.7137,
      complete: false,
    },
    measured: {
      volumeInBandUsd: 78_092_340,
      volumeInBandShare: 0.5109,
      feeUsd: 10.9869,
      coverage: {
        cause: "prefix",
        ratio: 0.6937,
        clamped: 0.6937,
        exceededOne: false,
        excessFraction: 0,
        tapeVolumeUsd: 152_855_368,
        candleVolumeUsd: 220_380_839,
      },
      complete: false,
    },
    lower: 66.9148,
    upper: 124.2704,
    day: "2026-12-03",
    ...overrides,
  };
}

function ready(outcome: FeeAuditOutcome): FeeAuditState {
  return { status: "ready", outcome };
}

describe("feeAuditPanel", () => {
  it("says it is reading the tape rather than rendering an empty section", () => {
    const panel = feeAuditPanel({ status: "loading" });

    expect(panel.lines).toHaveLength(1);
    expect(panel.lines[0]?.text).toContain("Reading the recorded trades");
    expect(panel.lines[0]?.kind).toBe("pending");
  });

  it("reports a tape that could not be read, without taking down the card", () => {
    const panel = feeAuditPanel({ status: "error", message: "HTTP 500" });

    expect(panel.lines[0]?.text).toContain("could not be read");
    expect(panel.lines[0]?.text).toContain("HTTP 500");
    expect(panel.lines[0]?.kind).toBe("missing");
  });

  it("still calls the fee above an estimate when the tape could not be read", () => {
    // The reader must not conclude the card's figure is invalid because the audit
    // failed. They are different claims about different evidence.
    const panel = feeAuditPanel({ status: "error", message: "HTTP 500" });

    expect(panel.lines[0]?.text).toContain("still the model's estimate");
  });

  it("carries the copy module's three lines when an audit ran", () => {
    const panel = feeAuditPanel(ready(audit()));

    expect(panel.lines).toHaveLength(3);
    expect(panel.lines[0]?.text).toContain("the model charged $15.39");
    expect(panel.lines[1]?.text).toContain("cannot establish the direction");
    expect(panel.lines[2]?.text).toContain("69.4%");
  });

  it("marks an audit's lines as findings", () => {
    const panel = feeAuditPanel(ready(audit()));

    expect(panel.lines.every((line) => line.kind === "finding")).toBe(true);
  });

  it("marks an unavailable outcome as a gap rather than a finding", () => {
    // "Not measured:" is not a result, and the class says so.
    const panel = feeAuditPanel(ready({ kind: "unavailable", reason: "no-tape" }));

    expect(panel.lines).toHaveLength(1);
    expect(panel.lines[0]?.kind).toBe("missing");
    expect(panel.lines[0]?.text).toContain("no trade tape is recorded");
  });

  it("gives every line a distinct key, so React cannot reuse one", () => {
    const panel = feeAuditPanel(ready(audit()));
    const keys = panel.lines.map((line) => line.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("keys the states apart, so a transition cannot reuse a line", () => {
    const pending = feeAuditPanel({ status: "loading" }).lines[0]?.key;
    const error = feeAuditPanel({ status: "error", message: "x" }).lines[0]?.key;
    const finding = feeAuditPanel(ready(audit())).lines[0]?.key;

    expect(new Set([pending, error, finding]).size).toBe(3);
  });
});
