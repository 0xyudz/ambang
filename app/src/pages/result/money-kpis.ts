/**
 * The result card's seven figures, restated as the mockup's KPI row.
 *
 * ## Why this is an adapter and not a second set of figures
 *
 * `resultFigures` already decided what the card states and paired each value with its assumption
 * sentence. This module's whole job is to move those same values into the shape `KpiRow` takes,
 * so the screen can open with the four money figures across the top the way the mockup does. A
 * fresh `formatUsdSigned` here would be a second formatting path, and the two would eventually
 * disagree about a sign or a decimal.
 *
 * ## Why the assumption sentence becomes the card's note
 *
 * `Kpi.note` is required and `Kpi` has no other slot for a qualification. The assumption lines
 * are the product's core honesty rule — a figure never appears without the sentence that says
 * what it assumes — so they travel across verbatim. They are longer than a typical scope line, and
 * the card is built to hold them: the note is the card's last row, at the small size, wrapping.
 *
 * ## Why a missing value keeps its reason
 *
 * `FigureValue`'s missing branch carries the sentence that explains the absence. `Kpi` takes
 * `value: null` plus a required `absent` string, so the reason crosses over unchanged and the
 * card prints it where the figure would have been — never as `0`.
 *
 * ## Why an unusable band becomes an absence and not a figure
 *
 * A fee band whose three edges are equal is not a narrow band; it is a band that could not be
 * computed, because the snapshot recorded no usable reserve. Printing its mid as a bare `$412`
 * would be the one thing the band exists to prevent. `hasUsableBand` is the same test
 * `BandDisplay` uses, so the card and the panel below cannot disagree about whether the band is
 * real.
 */
import { formatUsdWhole } from "../../../../core/format/usd.js";
import { hasUsableBand } from "./BandDisplay.js";
import type { FeeBand } from "../../../../core/engine/fees/sensitivity-band.js";
import type { Kpi } from "../../components/Kpi.js";
import type { ResultFigure } from "./result-figures.js";

/** What the card says when the band collapsed to a single value. */
const NO_RESERVE =
  "The snapshot records no usable reserve, so the fee cannot be shown as a range and is withheld.";

/**
 * The four money figures, as cards.
 *
 * Only the first four: fee, IL, net and the HODL comparison are the four readings of *what the
 * position did with money*, which is what the mockup's top row holds. The three behaviour figures
 * — time in range, cost threshold, exits — stay in the panel below, because they answer a
 * different question and putting seven cards across one row would make none of them a headline.
 */
export function moneyKpis(figures: readonly ResultFigure[]): readonly Kpi[] {
  return figures.slice(0, 4).map(kpiOf);
}

/** One figure, as a card. */
function kpiOf(figure: ResultFigure): Kpi {
  const label = figure.label === "vs HODL" ? "vs holding" : figure.label;

  if (figure.value.kind === "missing") {
    return { label, value: null, absent: figure.value.value.reason, note: figure.assumption };
  }
  if (figure.value.kind === "band") {
    return bandKpi(label, figure.value.band, figure.assumption);
  }

  return { label, value: figure.value.text, note: figure.assumption };
}

/**
 * The fee band, as one card.
 *
 * The panel below prints the band as a figure *and* its two edges, because a single fee number
 * would claim a precision the data does not have. A KPI card holds one line, so the mid is the
 * value and the edges are named in the assumption sentence that already accompanies it.
 */
function bandKpi(label: string, band: FeeBand, assumption: string): Kpi {
  if (!hasUsableBand(band)) {
    return { label, value: null, absent: NO_RESERVE, note: assumption };
  }

  return { label, value: formatUsdWhole(band.mid), note: assumption };
}
