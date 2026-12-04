/**
 * The band class for a survival share, as one table.
 *
 * ## Why this is a module of its own
 *
 * Two places draw a band swatch: the cells inside the SVG and the legend below it.
 * They must agree — a legend that says "80%+" beside a swatch the grid never uses is
 * worse than no legend — so the mapping lives here and both import it. It is also
 * the only place that knows a `null` band gets the hatch class rather than the zero
 * class, because "not measured" and "never worked" are the two readings a reader
 * most needs to keep apart.
 *
 * ## Why a table and not a template string
 *
 * `heatmap__band--${band}` reads fine until `band` is `null`, which would emit
 * `heatmap__band--null`. A record keyed on the union cannot express that, so the
 * compiler enforces the two cases.
 */
import type { SurvivalBand } from "../../../../core/format/survival-band.js";

const BAND_CLASS: Readonly<Record<SurvivalBand, string>> = {
  0: "heatmap__band heatmap__band--0",
  1: "heatmap__band heatmap__band--1",
  2: "heatmap__band heatmap__band--2",
  3: "heatmap__band heatmap__band--3",
  4: "heatmap__band heatmap__band--4",
};

/** The class for a band, shared with the legend so both draw the same swatch. */
export function bandClass(band: SurvivalBand | null): string {
  return band === null ? "heatmap__band heatmap__band--unknown" : BAND_CLASS[band];
}
