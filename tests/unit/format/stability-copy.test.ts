import { describe, it, expect } from "vitest";

import {
  STABILITY_DISCLOSURE,
  STABILITY_HEADING,
  stabilityVerdict,
  unmeasurableReason,
} from "../../../core/format/stability-copy.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../core/types/stability.js";

/**
 * The copy is the product's claim, so these tests are about what the sentences
 * are allowed to say, not about their wording.
 *
 * Four rules are pinned here:
 *
 * 1. The subject is always the range. No sentence may name a token as good or bad.
 * 2. A grid where nothing was measured is never described as unstable — that is a
 *    different claim from "every width failed".
 * 3. The robust sentence states the condition met, never an instruction.
 * 4. A grid where nothing cleared the target still prints a figure. "Everything
 *    failed" alone makes a grid that reached 49% indistinguishable from one that
 *    reached 3%, and the reader cannot judge urgency from it.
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
  const verdict = stabilityVerdict(
    gridOf([row(1, [0.5, 0.4, 0.3]), row(10, [0.6, 0.5, 0.45])], null),
  );

  it("says no width held up", () => {
    expect(verdict).toMatch(/No width/i);
  });

  it("does not suggest going wider", () => {
    expect(verdict).not.toMatch(/wider|increase|try/i);
  });

  it("prints the best worst-period share the grid reached", () => {
    // 45% is the highest `worstSurvival` across the two rows, reached at ±10%.
    expect(verdict).toContain("45%");
    expect(verdict).toContain("±10%");
  });

  it("names the width the best figure was reached at, not the first row", () => {
    // A sentence that printed ±1% beside 45% would attach the figure to the wrong
    // column — real number, wrong subject.
    expect(verdict).not.toContain("±1%");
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

  it("does not print a share, because there is none", () => {
    expect(verdict).not.toContain("%");
  });
});

describe("the unmeasurable reason", () => {
  it("names the period and the sample it would have needed", () => {
    const reason = unmeasurableReason(120, 27, 0, 10);

    expect(reason).toContain("120-day");
    expect(reason).toContain("10");
    expect(reason).toContain("27");
  });

  it("distinguishes a thin snapshot from a series the engine refused", () => {
    // Two different situations: the period is not in the history, or it is and the
    // model broke on it. The sentence a reader acts on differs.
    const thin = unmeasurableReason(120, 5, 0, 10);
    const refused = unmeasurableReason(120, 5, 40, 10);

    expect(thin).toContain("this snapshot supports 5");
    expect(refused).toContain("40 of 45");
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
