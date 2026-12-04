/**
 * The stability card: the verdict, the heatmap, the readout and the disclosure.
 *
 * ## Why the card owns the selection and the page owns the computation
 *
 * The page's job is to turn load states into screens. This component is only mounted
 * once the snapshot is in hand, so it can hold the selection state without null
 * checks. The grid arrives from a hook the page calls, because the page must render
 * the progress state before this card exists.
 *
 * ## Why the verdict is above the chart
 *
 * The chart is evidence, and the claim it supports should be readable before the
 * reader starts interpreting colour. A reader who reads the grid first has to
 * reconstruct the claim from eleven columns; a reader who reads the sentence first
 * knows what to look for.
 *
 * ## Why the selected width is not the position's width
 *
 * The result page links here with the width that was run, so the selection starts on
 * that column — the reader arrives looking at their own position. But the verdict is
 * about the grid, not about their position: a reader whose position sits at ±2% needs
 * to see that ±2% failed in every period, and starting the selection there is how
 * they find that out.
 */
import { useState } from "react";

import { StabilityHeatmap } from "./StabilityHeatmap.js";
import { cellReadout } from "./heatmap-readout.js";
import { isArrowKey, moveSelection } from "./heatmap-keys.js";
import { STABILITY_DISCLOSURE, STABILITY_HEADING, STABILITY_LEDE, stabilityVerdict, worstPeriodLine } from "../../../../core/format/stability-copy.js";
import type { HeatmapCell } from "./heatmap-types.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

export function StabilityCard({
  grid,
  widthPct,
  minWindows,
}: {
  readonly grid: StabilityGrid;
  /** The width the reader arrived with, used to place the initial selection. */
  readonly widthPct: number;
  readonly minWindows: number;
}) {
  const [selection, setSelection] = useState<HeatmapCell | null>(() => initialSelection(grid, widthPct));

  return (
    <section className="stability">
      <Verdict grid={grid} widthPct={widthPct} />
      <StabilityHeatmap
        grid={grid}
        selected={selection}
        onSelect={setSelection}
        onKeyDown={(event) => onKey(event, selection, grid, setSelection)}
      />
      <p className={selection === null ? "chart__readout chart__readout--idle" : "chart__readout"}>
        {cellReadout(grid, selection, minWindows)}
      </p>
      <p className="stability__disclosure">{STABILITY_DISCLOSURE}</p>
    </section>
  );
}

/**
 * The two sentences above the chart: what the grid measured, and what it found
 * about the width the reader arrived with.
 *
 * The second sentence is here because a reader coming from a result page has a
 * specific width in mind, and the grid's headline is about the grid. Without this
 * line they would have to find their own column and work out what it means.
 */
function Verdict({ grid, widthPct }: { readonly grid: StabilityGrid; readonly widthPct: number }) {
  return (
    <div className="stability__headline">
      <h2 className="stability__title">{STABILITY_HEADING}</h2>
      <p className="stability__lede">{STABILITY_LEDE}</p>
      <p className="stability__verdict">{stabilityVerdict(grid)}</p>
      <p className="stability__position">{worstPeriodLine(grid, widthPct)}</p>
    </div>
  );
}

/**
 * The starting selection: the reader's own width if the grid has that column, else
 * nothing.
 *
 * Deliberately not the first cell. A selection is a statement that this cell is the
 * one being read, and defaulting it to the top-left would put the readout on a cell
 * nobody chose. `null` shows the instruction instead, which is true.
 */
function initialSelection(grid: StabilityGrid, widthPct: number): HeatmapCell | null {
  const column = grid.widthsPct.indexOf(widthPct);
  if (column === -1) return null;

  return { column, row: 0 };
}

/** Arrow keys move the selection; any other key is left to the browser. */
function onKey(
  event: React.KeyboardEvent<SVGSVGElement>,
  selection: HeatmapCell | null,
  grid: StabilityGrid,
  setSelection: (cell: HeatmapCell) => void,
): void {
  if (!isArrowKey(event.key)) return;

  event.preventDefault();
  setSelection(
    moveSelection(selection, event.key, grid.widthsPct.length, grid.rows.length),
  );
}
