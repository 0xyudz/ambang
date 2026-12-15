/**
 * The Venue Structure section: the two measurements that qualify the price series.
 *
 * ## Why these two belong together and not with the record
 *
 * Exit dependency and wrapper basis both answer a question the price series cannot, because the
 * series is computed from this pool's own trades: how much of the exit runs through this venue,
 * and whether the unit being quoted is the asset or one wrapper of it. Trading hours and coverage
 * describe the *record* — what was measured and what files exist. Splitting them keeps "can I
 * trust this venue" apart from "can I trust this number", which is the distinction the panel
 * groups were built on.
 *
 * ## Why the bars are drawn from the panel rows and not from the scan
 *
 * Every bar here comes from `ExitPanel.rows` / `BasisPanel.rows` — the same rows the Advanced view
 * tabulates, whose shares and spreads were computed beside the headline sentence. Recomputing a
 * percentage from `reserveUsd` here would be the second interpretation of one measurement that
 * this whole area is built to prevent, so the view reads the number the row already carries.
 *
 * ## Why a refused measurement still renders a card
 *
 * "No exit scan was recorded" is a fact about this deployment and not a property of the pool, and
 * a card that vanished would read as "the exit is fine". So every card renders, with a dash where
 * the figure would be and the panel's own sentence in the availability slot.
 */
import { formatPctPoints } from "../../../../../core/format/pct.js";
import { formatUsdPrice } from "../../../../../core/format/usd.js";
import { panelSentence, shortAddress } from "./dashboard-text.js";
import type { DashboardBar, DashboardCard } from "./dashboard-types.js";
import type { BasisPanel } from "../../basis/basis-lines.js";
import type { WrapperBasisState } from "../../basis/useWrapperBasis.js";
import type { ExitPanel } from "../../exit/exit-lines.js";
import type { ExitDependencyState } from "../../exit/useExitDependency.js";
import type { ExitDependency } from "../../../../../core/types/exit-dependency.js";
import type { WrapperBasis } from "../../../../../core/types/wrapper-basis.js";

/** How many rows a dashboard bar list shows before the reader opens the evidence. */
const MAX_BARS = 6;

export type VenueInput = {
  readonly exitState: ExitDependencyState;
  readonly basisState: WrapperBasisState;
  readonly exit: ExitPanel;
  readonly basis: BasisPanel;
};

export function venueStructureCards(input: VenueInput): readonly DashboardCard[] {
  return [exitCard(input), basisCard(input)];
}

/**
 * How concentrated the stable exit is, as one figure and the venues behind it.
 *
 * The figure is the share of the token's stable reserve that sits in this pool — an upper bound,
 * because the scan is page-bounded — and the bars are the venues it is a share of.
 *
 * ## Why each bar is labelled by venue and address rather than by pool name
 *
 * `ExitRow.name` is the *pair* — every one of this pool's twelve stable routes is called
 * `MU / USDC` — so labelling the bars with it drew six identical rows. The evidence table can use
 * the name because a Venue column sits beside it; a bar row has no second column. The label is
 * therefore the venue plus a shortened address, which is the only field unique per row, and the
 * full address travels as the row's tooltip.
 */
function exitCard(input: VenueInput): DashboardCard {
  const reading = measuredExit(input.exitState);
  const bars = input.exit.rows.slice(0, MAX_BARS).map((row) => ({
    key: row.key,
    label: `${row.dex} \u00b7 ${shortAddress(row.key)}`,
    hint: `${row.name} \u2014 ${row.dex} \u2014 ${row.key}`,
    value: row.share,
    pct: row.sharePct,
    emphasis: row.isThisPool,
  }));

  return {
    key: "venue-exit",
    title: "Stable exit concentration",
    value: reading === null || reading.sharePct === null ? "\u2014" : formatPctPoints(reading.sharePct, 1),
    valueNote: reading === null || reading.sharePct === null ? null : "at most, in this pool",
    interpretation:
      reading === null || reading.effectiveVenues === null
        ? "How much of this token's stable exit runs through this venue, which is what decides whether leaving depends on one pool staying open."
        : `The stable exit behaves like ${reading.effectiveVenues.toFixed(2)} equally-sized venues, so this share is one pool against a set of alternatives rather than against a single rival.`,
    availability: exitAvailability(input.exitState, input.exit),
    available: reading !== null && reading.sharePct !== null,
    bars,
    detailId: "exit",
  };
}

/**
 * How far this pool's wrapper trades from its cheapest sibling.
 *
 * The figure is a **lower bound** on the dispersion, because the wrapper catalogue is page-bounded
 * and filtered by a volume floor: an unread cheaper wrapper can only shrink the measured spread.
 * The bars show where every wrapper sits, counted or not.
 *
 * ## Why the bars are scaled to the widest spread rather than to the track
 *
 * A wrapper spread is a few hundredths of a percentage point, and a bar whose width is that number
 * of percent is not a short bar — it is a bar of zero pixels. Measured on MU/USDC the row for this
 * pool was `width: 0.148208%` of a 72px track, and the two excluded wrappers rendered `width: 0%`:
 * six rows of nothing, which is the one thing a distribution chart must not draw.
 *
 * So the length is each row's spread **relative to the widest spread measured in this panel**, and
 * the figure printed at the end of the row stays the exact percentage-point spread. The bar is a
 * comparison between wrappers; the number is the measurement. The card's interpretation names the
 * full range the scale spans, so a full-length bar cannot be read as a large spread when the
 * sentence beside it says the whole set spans less than half a percent.
 *
 * ## Why the scale comes from every row and not from the rows drawn
 *
 * The list is capped at six rows, and on this pool those six are the *cheapest* six — the dearest
 * wrappers fall off the end. Scaling to the drawn rows would make the sixth bar full-length and
 * imply it was the widest in the set, when the range sentence says the set is wider. Taking the
 * maximum over all rows keeps the drawn bars proportional to the whole set the figure describes.
 */
function basisCard(input: VenueInput): DashboardCard {
  const reading = measuredBasis(input.basisState);
  const scale = widestSpread(input.basis.rows);
  const bars = input.basis.rows.slice(0, MAX_BARS).map((row) => ({
    key: row.key,
    label: row.symbol,
    hint: `${row.symbol} \u2014 ${row.issuer}`,
    value: row.spread,
    pct: scale === null || row.spreadPct === null ? null : (row.spreadPct / scale) * 100,
    emphasis: row.isThisPool,
  }));

  return {
    key: "venue-basis",
    title: "Wrapper price dispersion",
    value: reading === null || reading.spreadPct === null ? "\u2014" : formatPctPoints(reading.spreadPct, 2),
    valueNote: reading === null || reading.spreadPct === null ? null : "at least, above the cheapest",
    interpretation: basisInterpretation(reading),
    availability: basisAvailability(input.basisState, input.basis),
    available: reading !== null && reading.spreadPct !== null,
    bars,
    detailId: "basis",
  };
}

/**
 * The widest spread in the panel, which is the length of a full track, or `null`.
 *
 * `null` when no row has a spread at all — every wrapper excluded, or no priced wrappers — in which
 * case there is no scale and every bar is an empty track rather than a division by zero. A scale of
 * zero (all wrappers agree exactly) would divide by nothing, and is handled the same way: no bar is
 * drawn, and each row prints its own `0.00%`.
 */
function widestSpread(rows: BasisPanel["rows"]): number | null {
  const spreads = rows.map((row) => row.spreadPct).filter((pct): pct is number => pct !== null);
  if (spreads.length === 0) return null;

  const widest = Math.max(...spreads);
  return widest > 0 ? widest : null;
}

/**
 * What the wrapper set shows, or the question the card exists to answer.
 *
 * ## Why the range sentence is only used when both ends are priced
 *
 * The first version computed the width from `cheapest` and `dearest` and fell back to `0` when
 * either was absent, which printed "the full range is 0.00%, from —." — a fabricated zero and a
 * dangling clause. Two prices are required to state a range, so the sentence is only used when
 * there are two, and the card falls back to naming the question instead.
 */
function basisInterpretation(reading: WrapperBasis | null): string {
  const question =
    "Whether the unit this pool quotes is the asset or one wrapper of it, and how far that wrapper trades from its siblings.";

  if (reading === null || reading.countedCount < 2) return question;

  const range = rangeOf(reading);
  const label = cheapestLabel(reading);
  if (range === null || label === null) return question;

  return `Across ${String(reading.countedCount)} priced wrappers the full range is ${formatPctPoints(range, 2)}, from ${label}.`;
}

/** The measured reading behind an exit panel, or `null` when the panel is not a measurement. */
function measuredExit(state: ExitDependencyState): ExitDependency | null {
  return state.status === "ready" ? state.reading : null;
}

function measuredBasis(state: WrapperBasisState): WrapperBasis | null {
  return state.status === "ready" ? state.reading : null;
}

/**
 * The availability line for the exit card.
 *
 * A measured card still carries a caveat — the bound and the exclusion rule — because the figure
 * is easy to over-read. Every other state carries the panel's own sentence, so the reader is told
 * what happened rather than shown a dash with no explanation.
 */
function exitAvailability(state: ExitDependencyState, panel: ExitPanel): string {
  if (state.status !== "ready") return firstLine(panel);
  if (state.reading.truncated) {
    return "The scan stopped at its page limit, so this share is a maximum: pools beyond it exist and are all smaller than the smallest one counted.";
  }

  return "Counted from the reserve the API publishes for each stablecoin-paired pool. Reserve is not depth, so this is not a price-impact estimate.";
}

function basisAvailability(state: WrapperBasisState, panel: BasisPanel): string {
  if (state.status !== "ready") return firstLine(panel);
  if (state.reading.unavailable !== null) return firstLine(panel);

  return "Both prices are the aggregated onchain tokenized market, not the underlying share's spot price, so this is dispersion between wrappers and not a premium over the stock.";
}

/**
 * The panel's first sentence, which in every non-measured state is the reason.
 *
 * Taken from the panel rather than written again here: the builder already words each absence,
 * and a second wording would let the card and the evidence disagree about the same missing file.
 */
function firstLine(panel: { readonly lines: readonly { readonly text: string }[] }): string {
  return panelSentence(panel.lines[0]?.text ?? "Nothing was recorded for this measurement.");
}

/**
 * The width of the whole wrapper set, in percentage points, or `null`.
 *
 * `null` rather than `0` when either end is unpriced: a zero-width range would claim the wrappers
 * agree, which is a measurement nobody took.
 */
function rangeOf(reading: WrapperBasis): number | null {
  const cheap = reading.cheapest?.priceUsd ?? null;
  const dear = reading.dearest?.priceUsd ?? null;
  if (cheap === null || dear === null || !(cheap > 0)) return null;

  return (dear / cheap - 1) * 100;
}

/** The two ends of the priced set, as one phrase, or `null` when they are not both known. */
function cheapestLabel(reading: WrapperBasis): string | null {
  const cheap = reading.cheapest?.priceUsd ?? null;
  const dear = reading.dearest?.priceUsd ?? null;
  if (cheap === null || dear === null) return null;

  // `formatUsdPrice`, not `formatUsdCompact`: these are two prices, and the compact formatter is
  // the chart-axis one — it rounds to whole dollars below $1,000, so the committed MU wrappers'
  // $715.21 and $719.93 both printed as `$716` and `$720`, losing the range the sentence is
  // about. A price has to keep the decimals that distinguish it from its neighbour.
  return `${formatUsdPrice(cheap)} to ${formatUsdPrice(dear)}`;
}

/** Re-exported for the section's own bar renderer, which needs the same row shape. */
export type { DashboardBar };
