import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { PeriodProfileChart } from "../../../../app/src/pages/stability/PeriodProfileChart.js";
import { survivalY } from "../../../../app/src/pages/stability/profile-geometry.js";
import { periodProfile } from "../../../../core/format/period-profile.js";
import { PLOT } from "../../../../app/src/components/charts/chart-geometry.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../../core/types/stability.js";

/**
 * The chart, rendered to static markup.
 *
 * The chart is the screen's evidence, so the assertions are about the four things a
 * reader must be able to read off it without a pointer:
 *
 *   1. Every period's share is printed, not just the endpoints — colour and position
 *      are second cues.
 *   2. The target is drawn as a rule, so "held up" has a visible threshold.
 *   3. The value axis is fixed at 0–100%, so two pools can be compared.
 *   4. An unmeasured period is a gap, never a zero.
 *
 * The figures are the real Orca SOL/USDC ±15% profile — 94, 88, 83, 82, 96 — which
 * dips at 60 days.
 */

const DAYS = [7, 14, 30, 60, 120];

function cellOf(windowDays: number, survival: number | null): StabilityCell {
  return { widthPct: 15, windowDays, survival, windows: survival === null ? 0 : 100, failures: 0 };
}

function gridOf(shares: readonly (number | null)[]): StabilityGrid {
  const cells = shares.map((share, index) => cellOf(DAYS[index]!, share));
  const measurable = shares.filter((share): share is number => share !== null);

  const row: StabilityRow = {
    widthPct: 15,
    cells,
    worstSurvival: measurable.length === 0 ? null : Math.min(...measurable),
    bestSurvival: measurable.length === 0 ? null : Math.max(...measurable),
  };

  return {
    widthsPct: [15],
    windowDays: DAYS,
    rows: [row],
    robustWidthPct: 15,
    survivalTarget: 0.8,
  };
}

function render(shares: readonly (number | null)[], selected: number | null = null): string {
  const profile = periodProfile(gridOf(shares), 15)!;

  return renderToStaticMarkup(
    <PeriodProfileChart
      profile={profile}
      target={0.8}
      selected={selected}
      onSelect={() => undefined}
      onKeyDown={() => undefined}
    />,
  );
}

const ORCA = [0.94, 0.88, 0.83, 0.82, 0.96];

describe("the line", () => {
  it("draws one path through a fully measured profile", () => {
    const html = render(ORCA);

    expect(html.match(/class="profile__path"/g)).toHaveLength(1);
  });

  it("starts the path at the first period's slot and ends at the last", () => {
    const html = render(ORCA);
    const d = /class="profile__path" d="([^"]+)"/.exec(html)?.[1] ?? "";
    const firstX = (PLOT.left + (PLOT.right - PLOT.left) / 10).toFixed(2);

    expect(d.startsWith(`M${firstX},`)).toBe(true);
    // Four `L` commands follow the `M`: five points, one run.
    expect(d.match(/L/g)).toHaveLength(4);
  });

  it("splits the line around an unmeasured period instead of drawing through it", () => {
    // Drawing through a gap invents a collapse to zero and back — the most alarming
    // shape the chart can produce and the least true. Two runs either side of the
    // gap mean two paths and two `M` commands; one path with three `L`s would be the
    // bug this test exists to catch.
    const html = render([0.94, 0.88, null, 0.82, 0.96]);
    const paths = [...html.matchAll(/class="profile__path" d="([^"]+)"/g)].map((match) => match[1]!);

    expect(paths).toHaveLength(2);
    expect(paths.every((d) => (d.match(/L/g) ?? []).length === 1)).toBe(true);
    expect(paths.join(" ").match(/M/g)).toHaveLength(2);
  });

  it("draws no path at all when every measured point stands alone", () => {
    // A run of one point is a marker, not a line. An `M` with no `L` draws nothing,
    // so emitting it would only add an empty path for a test to special-case.
    const html = render([0.94, null, 0.83, null, 0.96]);

    expect(html).toContain('class="profile__line"');
    expect(html).not.toContain('class="profile__path"');
  });

  it("draws no line at all when nothing was measured", () => {
    expect(render([null, null, null, null, null])).not.toContain('class="profile__path"');
  });
});

describe("the points", () => {
  it("prints every measured period's share, not just the endpoints", () => {
    const html = render(ORCA);

    for (const share of ["94%", "88%", "83%", "82%", "96%"]) {
      expect(html).toContain(`>${share}<`);
    }
  });

  it("draws one dot per measured period", () => {
    expect(render(ORCA).match(/class="profile__dot"/g)).toHaveLength(5);
  });

  it("marks an unmeasured period with a hollow ring on the floor and an em dash", () => {
    // A filled mark would read as a measurement that landed at zero.
    const html = render([0.94, null, 0.83, null, 0.96]);

    expect(html.match(/class="profile__point-missing"/g)).toHaveLength(2);
    expect(html.match(/profile__value--missing/g)).toHaveLength(2);
    expect(html).toContain("—");
  });

  it("never prints a zero for a period that was not measured", () => {
    // The axis legitimately labels 0%, so the assertion is on the point labels: a
    // measured zero would mean "every start lost money", which is a finding, not a
    // gap.
    const html = render([0.94, null, 0.83, null, 0.96]);
    const labels = [...html.matchAll(/class="profile__value[^"]*"[^>]*>([^<]*)</g)].map(
      (match) => match[1]!,
    );

    expect(labels).toContain("—");
    expect(labels).not.toContain("0%");
  });

  it("carries the period length on every point, so the readout can be driven by it", () => {
    const html = render(ORCA);

    for (const days of DAYS) {
      expect(html).toContain(`data-period="${String(days)}"`);
    }
  });

  it("highlights the selected period", () => {
    expect(render(ORCA, 3)).toContain("profile__point--selected");
    expect(render(ORCA, null)).not.toContain("profile__point--selected");
  });
});

describe("the target rule", () => {
  it("draws the survival target so 'held up' has a visible threshold", () => {
    const html = render(ORCA);
    const y = String(survivalY(0.8));

    expect(html).toContain('class="profile__target-line"');
    expect(html).toContain(`y1="${y}"`);
  });

  it("labels the target with its value, at the right where no point label reaches", () => {
    // At the left the label collided with the first point's own value whenever that
    // share sat near the target — exactly when a reader is comparing the two.
    const html = render(ORCA);
    const label = /class="profile__target-label"[^>]*x="([^"]+)"[^>]*text-anchor="([^"]+)"/.exec(html);

    expect(html).toContain("target 80%");
    expect(label?.[1]).toBe(String(PLOT.right));
    expect(label?.[2]).toBe("end");
  });
});

describe("the axes", () => {
  it("fixes the value axis at 0–100% rather than fitting it to the data", () => {
    // A fitted axis would make 96%→98% fill the chart and look as dramatic as
    // 12%→88%. The bounds are the same on every pool, so screenshots compare.
    const html = render(ORCA);

    for (const tick of ["0%", "25%", "50%", "75%", "100%"]) {
      expect(html).toContain(`>${tick}<`);
    }
  });

  it("labels every period under its own slot", () => {
    const html = render(ORCA);

    for (const days of ["7d", "14d", "30d", "60d", "120d"]) {
      expect(html).toContain(`>${days}<`);
    }
  });

  it("names both axes, so the horizontal one is not read as a date", () => {
    const html = render(ORCA);

    expect(html).toContain("Share that ended ahead");
    expect(html).toContain("Period length");
  });

  it("draws one gridline per period, so a slot can be followed down to its label", () => {
    expect(render(ORCA).match(/class="profile__grid-line"/g)).toHaveLength(5);
  });
});

describe("what the chart tells a screen reader", () => {
  it("names the width, both ends and the axis's real meaning", () => {
    const label = /aria-label="([^"]+)"/.exec(render(ORCA))?.[1] ?? "";

    expect(label).toContain("±15%");
    expect(label).toContain("Lowest share 82% at 60 days");
    expect(label).toContain("highest 96% at 120 days");
    expect(label).toContain("not a date");
  });

  it("says so when nothing could be measured, rather than describing an empty line", () => {
    const label = /aria-label="([^"]+)"/.exec(render([null, null, null, null, null]))?.[1] ?? "";

    expect(label).toContain("No period could be measured");
  });
});
