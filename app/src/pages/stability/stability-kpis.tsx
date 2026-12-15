/**
 * The stability grid's headline figures, as KPI cards.
 *
 * ## Why these four, and not the mockups' four
 *
 * The mockups lead with four cards, and this screen leads with four too — but they are the
 * four numbers the grid actually contains. `StabilityGrid` holds `robustWidthPct`,
 * `survivalTarget`, `widthsPct`, `windowDays` and per-row `worstSurvival`/`bestSurvival`.
 * Those are the measurements; anything else would have to be invented.
 *
 * ## Why the worst period is the second card and not the average
 *
 * `worstSurvival` is the lowest share across a row's measurable cells, and it is the number
 * the screen exists to expose: a width that only works on average fails in the period the
 * reader happens to live through. There is no "average survival" card here for the same
 * reason — adding one would put the number the screen was built to argue against at the top
 * of the page, in the largest type on it.
 *
 * ## Why every absence is a sentence with its own reason
 *
 * `robustWidthPct` is `null` when no width cleared the target, and `worstSurvival` is `null`
 * when no cell was measurable. Those are two different findings — "nothing worked" and
 * "nothing was measured" — and rendering either as `0` or as `—` would merge them. Each card
 * carries the reason the grid itself recorded.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { Icon } from "../../components/Icon.js";
import type { Kpi } from "../../components/Kpi.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

/** The width of the strongest row, for the sentence about what the grid did reach. */
function strongestRow(grid: StabilityGrid) {
  return grid.rows.reduce<StabilityGrid["rows"][number] | null>((best, row) => {
    if (row.worstSurvival === null) return best;
    if (best === null) return row;
    return row.worstSurvival > (best.worstSurvival ?? 0) ? row : best;
  }, null);
}

export function stabilityKpis(grid: StabilityGrid): readonly Kpi[] {
  return [
    robustWidth(grid),
    worstPeriod(grid),
    periodsTested(grid),
    target(grid),
  ];
}

/**
 * The narrowest width whose worst period still cleared the target.
 *
 * `null` here means the grid ran and no width cleared it — which is a finding, not a gap.
 * The card says so in the reason, and names the best the grid did reach so the reader is not
 * left with only a negative.
 */
function robustWidth(grid: StabilityGrid): Kpi {
  const width = grid.robustWidthPct;

  if (width !== null) {
    return {
      icon: <Icon name="shield" />,
      label: "Robust width",
      value: `±${formatPctPoints(width, 0)}`,
      note: "The narrowest width whose worst period still cleared the target.",
    };
  }

  const strongest = strongestRow(grid);
  const best =
    strongest === null
      ? "No width could be measured across these periods."
      : `The strongest width was ±${formatPctPoints(strongest.widthPct, 0)}, whose worst period ` +
        `reached ${formatPctPoints((strongest.worstSurvival ?? 0) * 100, 0)}.`;

  return {
    icon: <Icon name="shield" />,
    label: "Robust width",
    value: null,
    absent: `No width cleared the target on this pool's recorded history. ${best}`,
    note: "Measured against the worst period, not the average.",
  };
}

/**
 * The lowest share across the widths tested.
 *
 * This is the grid's own floor: the period that went worst, for whichever width did worst.
 * A reader who wants to know "how bad could my period have been" is asking this question.
 */
function worstPeriod(grid: StabilityGrid): Kpi {
  const measured = grid.rows.flatMap((row) => (row.worstSurvival === null ? [] : [row]));
  const floor = measured.reduce<number | null>(
    (worst, row) => (worst === null ? row.worstSurvival : Math.min(worst, row.worstSurvival ?? worst)),
    null,
  );

  if (floor === null) {
    return {
      icon: <Icon name="alert" />,
      label: "Worst period",
      value: null,
      absent:
        "No cell had enough starting points to support a share, so no period was measured.",
      note: "The share of entries that ended ahead in the least forgiving period.",
    };
  }

  return {
    icon: <Icon name="alert" />,
    label: "Worst period",
    value: formatPctPoints(floor * 100, 1),
    note: "The share of entries that ended ahead in the least forgiving period measured.",
  };
}

/** How much of the grid could be measured at all — the scope of the three cards beside it. */
function periodsTested(grid: StabilityGrid): Kpi {
  const cells = grid.rows.flatMap((row) => row.cells);
  const measurable = cells.filter((cell) => cell.survival !== null).length;

  return {
    icon: <Icon name="layers" />,
    label: "Cells measured",
    value: `${String(measurable)} of ${String(cells.length)}`,
    note: `Across ${String(grid.widthsPct.length)} widths and ${String(grid.windowDays.length)} period lengths. A cell with too few starting points is not a zero.`,
  };
}

/** The target the verdict was measured against, so the reader can check the other three. */
function target(grid: StabilityGrid): Kpi {
  return {
    icon: <Icon name="check" />,
    label: "Survival target",
    value: formatPctPoints(grid.survivalTarget * 100, 0),
    note: "The share of starting points a width had to clear in every period to count as robust.",
  };
}
