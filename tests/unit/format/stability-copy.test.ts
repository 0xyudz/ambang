import { describe, it, expect } from "vitest";

import {
  STABILITY_DISCLOSURE,
  STABILITY_HEADING,
  stabilityVerdict,
  unmeasurableReason,
  worstPeriodLine,
} from "../../../core/format/stability-copy.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../core/types/stability.js";

/**
 * The copy is the product's claim, so these tests are about what the sentences
 * are allowed to say, not about their wording.
 *
 * Three rules are pinned here:
 *
 * 1. The subject is always the range. No sentence may name a token as good or bad.
 * 2. A grid where nothing was measured is never described as unstable — that is a
 *    different claim from "every width failed".
 * 3. The robust sentence states the condition met, never an instruction.
 */

function cell(widthPct: number, windowDays: number, survival: number | null): StabilityCell {
  return { widthPct, windowDays, survival, windows: survival === null ? 0 : 100, failures: 0 };
}

function row(widthPct: number, shares: readonly (number | null)[]): StabilityRow {
  const cells = shares.map((share, index) => cell(widthPct, [7, 30, 120][index]!, share));
  const measurable = shares.filter((share): share is number => share !== null);

  return {
    widthPct,
    cells,
    worstSurvival: measurable.length === 0 ? null : Math.min(...measurable),
    bestSurvival: measurable.length === 0 ? null : Math.max(...measurable),
  };
}

function gridOf(rows: readonly StabilityRow[], robustWidthPct: number | null): StabilityGrid {
  return {
    widthsPct: rows.map((entry) => entry.widthPct),
    windowDays: [7, 30, 120],
    rows,
    robustWidthPct,
    survivalTarget: 0.8,
  };
}

describe("the verdict when a width held up", () => {
  const grid = gridOf([row(10, [0.9, 0.85, 0.95])], 10);
  const verdict = stabilityVerdict(grid);

  it("names the width", () => {
    expect(verdict).toContain("±10%");
  });

  it("says how many periods were tested", () => {
    expect(verdict).toContain("3");
  });

  it("states the target it cleared", () => {
    expect(verdict).toContain("80%");
  });

  it("does not tell the reader to use it", () => {
    expect(verdict).not.toMatch(/\buse\b|\bshould\b|\brecommend/i);
  });
});

describe("the verdict when nothing held up", () => {
  const verdict = stabilityVerdict(gridOf([row(1, [0.5, 0.4, 0.3])], null));

  it("says no width held up", () => {
    expect(verdict).toMatch(/No width/i);
  });

  it("does not suggest going wider", () => {
    expect(verdict).not.toMatch(/wider|increase|try/i);
  });
});

describe("the verdict when nothing could be measured", () => {
  const verdict = stabilityVerdict(gridOf([row(1, [null, null, null])], null));

  it("says it could not be measured", () => {
    expect(verdict).toMatch(/could be measured/i);
  });

  it("does not call the grid unstable", () => {
    // "Nothing was measured" and "everything failed" are different claims.
    expect(verdict).not.toMatch(/failed|unstable/i);
  });
});

describe("the worst-period line", () => {
  it("names the period that was worst", () => {
    expect(worstPeriodLine(gridOf([row(10, [0.9, 0.5, 0.95])], null), 10)).toContain("30 days");
  });

  it("reports the worst share and the best share", () => {
    const line = worstPeriodLine(gridOf([row(10, [0.9, 0.5, 0.95])], null), 10);

    expect(line).toContain("50%");
    expect(line).toContain("95%");
  });

  it("says the width could not be measured when no cell is measurable", () => {
    expect(worstPeriodLine(gridOf([row(10, [null, null, null])], null), 10)).toMatch(
      /could not be measured/i,
    );
  });

  it("says the width could not be measured when it is not in the grid", () => {
    expect(worstPeriodLine(gridOf([row(10, [0.9, 0.9, 0.9])], null), 42)).toMatch(
      /could not be measured/i,
    );
  });
});

describe("the unmeasurable reason", () => {
  it("is empty for a measured cell", () => {
    expect(unmeasurableReason(cell(10, 30, 0.5), 10)).toBe("");
  });

  it("names the period and the sample it would have needed", () => {
    const reason = unmeasurableReason(cell(10, 120, null), 10);

    expect(reason).toContain("120-day");
    expect(reason).toContain("10");
  });
});

describe("the fixed copy", () => {
  it("asks about the period, not about the token", () => {
    expect(STABILITY_HEADING).toMatch(/period/i);
    expect(STABILITY_HEADING).not.toMatch(/token|coin|price will/i);
  });

  it("says the grid is history, not a forecast", () => {
    expect(STABILITY_DISCLOSURE).toMatch(/not a forecast/i);
  });
});
