/**
 * The stability heatmap: the SVG shell, the legend, and the pointer.
 *
 * ## Why a heatmap and not another line chart
 *
 * The screen this replaced drew net result against width, with the window held
 * fixed. On all six committed pools that curve rose monotonically, so the only
 * thing it could say was "wider", which is not advice. A heatmap adds the second
 * axis the curve was missing — which period you picked — and the picture that
 * results has structure a single line cannot: a column that is uniform down the page
 * is a width that survives any period, and a column that fades toward the top is a
 * width that only worked because of a long window.
 *
 * ## Why the marks live in `HeatmapMarks.tsx`
 *
 * This module owns the element, the events and the legend. The marks are geometry:
 * given the grid, they emit rectangles and text. Splitting them keeps both files
 * inside the size limit and keeps this one readable as a component rather than as a
 * drawing.
 *
 * ## Why the axes are drawn by hand rather than with `Axis`
 *
 * `Axis` maps a continuous domain to positions and picks 1/2/5 ticks. Both axes here
 * are **categorical** — `[1, 2, 3, 5, 7, 10, …]` is not evenly spaced — so a tick
 * generator would either label the wrong values or label them in the wrong places.
 * The headers are the arrays themselves, placed by `heatmap-layout.ts`.
 *
 * ## Why every cell prints its own number
 *
 * Colour is a second cue, never the only one: a reader who cannot distinguish the
 * bands, or who is looking at a greyscale screenshot, must still be able to read the
 * grid. So each cell carries its share as text, and the text is the primary reading.
 *
 * ## Why nothing animates
 *
 * An entrance animation delays the number, and the number is the point. There is no
 * transition on any rect and no mount state.
 */
import { CHART_HEIGHT, CHART_WIDTH } from "../../components/charts/chart-geometry.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { bandEdges } from "../../../../core/format/survival-band.js";
import { AxisNames, Headers, PlotFrame, UnknownHatch } from "./HeatmapMarks.js";
import { Cells } from "./heatmap-cells.js";
import { bandClass } from "./heatmap-band.js";
import { cellAtPosition } from "./heatmap-layout.js";
import type { HeatmapCell } from "./heatmap-types.js";
import type { SurvivalBand } from "../../../../core/format/survival-band.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

export type HeatmapProps = {
  readonly grid: StabilityGrid;
  /** The cell the reader is on, or `null` before they have chosen one. */
  readonly selected: HeatmapCell | null;
  readonly onSelect: (cell: HeatmapCell | null) => void;
  readonly onKeyDown: (event: React.KeyboardEvent<SVGSVGElement>) => void;
};

export function StabilityHeatmap({ grid, selected, onSelect, onKeyDown }: HeatmapProps) {
  // Columns are widths and rows are periods, so the two counts come from the two
  // axes — not from `grid.rows`, which is indexed by **width**. Reading the row
  // count from `grid.rows` gives the number of widths, and the cells then fill
  // only the top `periods / widths` of the plot.
  const columns = grid.widthsPct.length;
  const rows = grid.windowDays.length;

  return (
    <figure className="chart">
      <svg
        className="chart__svg heatmap"
        viewBox={`0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`}
        role="img"
        tabIndex={0}
        aria-label={ariaLabel(grid)}
        onKeyDown={onKeyDown}
        onMouseMove={(event) => onSelect(pointerCell(event, columns, rows))}
        onMouseLeave={() => onSelect(null)}
      >
        <PlotFrame />
        <UnknownHatch />
        <Headers grid={grid} columns={columns} rows={rows} />
        <Cells grid={grid} selected={selected} columns={columns} rows={rows} />
        <AxisNames />
      </svg>
      <BandLegend target={grid.survivalTarget} />
    </figure>
  );
}

/**
 * The legend, built from the same edges the cells were coloured with.
 *
 * The top band is labelled `80%+` rather than `80–100%` because the bands are
 * open-ended at the top: a share of exactly 100% and a share of 80% are drawn the
 * same, and the label should not imply a ceiling that is not drawn.
 */
function BandLegend({ target }: { readonly target: number }) {
  const edges = bandEdges(target);

  return (
    <div className="heatmap__legend" aria-hidden="true">
      {edges.map((edge, band) => (
        <span key={edge} className="heatmap__legend-item">
          <span className={bandClass(band as SurvivalBand)} />
          {formatPctPoints(edge * 100, 0)}+
        </span>
      ))}
      <span className="heatmap__legend-item">
        <span className="heatmap__band heatmap__band--unknown" />not measured
      </span>
    </div>
  );
}

/**
 * Which cell the pointer is over, or `null` when it is outside the plot.
 *
 * The viewBox has the element's own aspect ratio (see `chart-geometry.ts`), so the
 * scale factor is one division in each direction and no measurement of a content
 * rectangle is needed.
 */
function pointerCell(
  event: React.MouseEvent<SVGSVGElement>,
  columns: number,
  rows: number,
): HeatmapCell | null {
  const box = event.currentTarget.getBoundingClientRect();
  if (!(box.width > 0) || !(box.height > 0)) return null;

  return cellAtPosition(
    ((event.clientX - box.left) / box.width) * CHART_WIDTH,
    ((event.clientY - box.top) / box.height) * CHART_HEIGHT,
    columns,
    rows,
  );
}

/** What a screen reader hears instead of the picture. */
function ariaLabel(grid: StabilityGrid): string {
  const best = grid.robustWidthPct;
  const head =
    best === null
      ? "Stability heatmap. No width held up in every period tested."
      : `Stability heatmap. ±${formatPctPoints(best, 0)} held up in every period tested.`;

  return `${head} Rows are period lengths, columns are range widths, and every cell prints its own survival share.`;
}
