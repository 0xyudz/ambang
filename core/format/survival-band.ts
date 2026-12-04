/**
 * Turning a survival share into a colour band, for the heatmap.
 *
 * ## Why bands and not a continuous gradient
 *
 * A continuous gradient looks more precise than the measurement is, and it makes
 * two cells a fraction of a percent apart render as different colours. A band says
 * "these cells are in the same neighbourhood", which is the claim the grid can
 * actually support, and the exact percentage is printed inside every cell so no
 * precision is lost — the band is a second cue, not the reading.
 *
 * ## Why the top band starts at 80%
 *
 * `survivalTarget` is 80% in the shipped config, and the screen's headline verdict
 * is "the narrowest width whose worst period cleared the target". If the top band
 * began anywhere else, the picture would disagree with the sentence beside it: a
 * cell could be drawn in the "good" colour while the verdict said it failed. So the
 * band edges are placed at the target rather than at even fifths of the range.
 *
 * The bands below it are even quarters of the remaining range, which is a
 * presentational choice with no claim attached — they exist to make the picture
 * readable, and nothing in the product reads them.
 *
 * ## Why unknown is its own band
 *
 * A cell that could not be measured is not "0% survival". It gets its own band, its
 * own hatch pattern, and an em dash, so a period the snapshot cannot cover never
 * looks like a period the position failed in.
 */
import type { StabilityGrid } from "../types/stability.js";

/** Four quarters below the target, then the target band itself. */
export const BAND_COUNT = 5;

export type SurvivalBand = 0 | 1 | 2 | 3 | 4;

/**
 * Which band a share falls in, or `null` when nothing was measured.
 *
 * The share is inclusive at the bottom of each band: a share of exactly 0.6 is in
 * band 3, not band 2. That matters at the top edge, where a cell exactly at the
 * target must be in the top band — otherwise a width could clear the target and be
 * drawn as failing.
 */
export function survivalBand(survival: number | null, target: number): SurvivalBand | null {
  if (survival === null) return null;

  const edges = bandEdges(target);

  // Walk from the top: the first edge at or below the share wins.
  for (let index = edges.length - 1; index >= 0; index -= 1) {
    if (survival >= edges[index]!) return index as SurvivalBand;
  }

  return 0;
}

/**
 * The lower edge of each band, ascending, with the top edge at `target`.
 *
 * With a target of 0.8 this is `[0, 0.2, 0.4, 0.6, 0.8]`. The steps below the
 * target are `target / 4`, so the bands stay evenly spaced whatever the target is
 * configured to be.
 *
 * ## Why the edges are rounded
 *
 * `0.8 * 3 / 4` is `0.6000000000000001`, not `0.6`. Left alone, a share of exactly
 * 60% would compare below its own band's lower edge and fall into the band beneath
 * it — so the same grid would draw differently depending on which side of a
 * rounding error a share landed. `toPrecision(12)` is far inside a double's
 * precision and far outside anything a share needs, so it cannot move a real value.
 */
export function bandEdges(target: number): readonly number[] {
  if (!(target > 0) || target > 1) {
    throw new RangeError(`bandEdges: target must be in (0, 1], got ${String(target)}.`);
  }

  return Array.from({ length: BAND_COUNT }, (_, index) =>
    Number(((target * index) / (BAND_COUNT - 1)).toPrecision(12)),
  );
}

/**
 * The label for one band, used by the legend.
 *
 * Ranges are printed as `40–60%`, half-open at the top except for the last band,
 * which has to include its upper edge or the legend would leave 100% unaccounted
 * for.
 */
export function bandLabel(band: SurvivalBand, target: number): string {
  const edges = bandEdges(target);
  const low = Math.round(edges[band]! * 100);
  const high = Math.round((edges[band + 1] ?? 1) * 100);

  return `${String(low)}–${String(high)}%`;
}

/**
 * How many cells of each band the grid holds, so the legend can say "no cell fell
 * in this band" instead of implying the colour means something here.
 */
export function bandCounts(grid: StabilityGrid): Readonly<Record<SurvivalBand, number>> {
  const counts: Record<SurvivalBand, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };

  for (const row of grid.rows) {
    for (const cell of row.cells) {
      const band = survivalBand(cell.survival, grid.survivalTarget);
      if (band !== null) counts[band] += 1;
    }
  }

  return counts;
}
