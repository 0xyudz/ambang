/**
 * A ring divided into shares, with the total written in the middle.
 *
 * ## Why a donut and not a bar
 *
 * The mockups use this shape for one specific question: "how is this one whole divided among
 * its parts". The parts sum to a total that is itself the headline (total P&L, the exit set,
 * the fee decomposition), so the ring is a picture of a *closed* set. A bar chart would draw
 * the same numbers and lose the claim that they add up.
 *
 * ## Why the arcs are drawn with `stroke-dasharray` on one circle each
 *
 * The alternative is one `<path>` per wedge with real arc geometry — two `atan2` calls, a
 * large-arc flag, and a sweep flag per segment, all of which have to agree or the ring closes
 * in the wrong place. A circle with a dash offset draws the same arc with one number, and the
 * numbers are trivially checkable: circumference × fraction. The segments are stacked by
 * rotating each circle back by the sum of the shares before it, so segment *n* starts where
 * segment *n−1* ended.
 *
 * ## Why a share with no denominator is not a zero
 *
 * `share` is `number | null`. A `null` share means the denominator was not measured, which is
 * not "this part is 0% of the total" — it is "this total has no total". The row still renders
 * — dropping it would make the set look smaller and more agreeing than it is — with an empty
 * swatch and a dash for its value, which is the same statement the evidence table makes.
 *
 * ## Why the ring is `aria-hidden` and the legend is not
 *
 * Every share is printed in the legend beside its own label. Announcing the ring as well would
 * read the same six numbers twice, and the ring on its own carries no number a reader could
 * read off it. The legend is the accessible version of the drawing.
 */
import type { ReactNode } from "react";

/** One slice of the whole. */
export type DonutSlice = {
  readonly key: string;
  readonly label: string;
  /** The formatted figure for this slice, printed in the legend. */
  readonly value: string;
  /** The formatted share, or `null` when there is no denominator to divide by. */
  readonly share: string | null;
  /** The share as a fraction of 1, or `null` for the same reason. */
  readonly fraction: number | null;
};

export type DonutProps = {
  readonly slices: readonly DonutSlice[];
  /** What the ring's centre says: the total, and what it is the total of. */
  readonly centre: ReactNode;
  /** The ring's own name, for the figure's accessible description. */
  readonly summary: string;
  /**
   * Whether the ring draws its own key, or the caller draws one.
   *
   * The ring is normally accompanied by the rows it is drawn from, and those rows *are* the
   * legend — same labels, same figures, same shares. That is the right default.
   *
   * A caller that draws the key itself passes `false`, and then it owes the reader the same
   * thing the legend would have given: every slice's label, value and share, visible. The
   * passport card is the one such caller — its four ticks are richer than a legend (each carries
   * a sentence, not just a number) and a legend beside them printed the same four rows twice in
   * half the width, which crushed both.
   *
   * The ring stays `aria-hidden` in that case too, because the caller's rows carry the
   * accessible text; `summary` is on the figure either way.
   */
  readonly showLegend?: boolean;
};

/** The drawn ring's radius, in the `viewBox`'s own units. */
const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function Donut({ slices, centre, summary, showLegend = true }: DonutProps) {
  const drawable = slices.filter((slice) => slice.fraction !== null && slice.fraction > 0);
  if (drawable.length === 0) return null;

  return (
    <div className={showLegend ? "donut" : "donut donut--bare"} role="group" aria-label={summary}>
      <Ring slices={drawable} centre={centre} summary={summary} />
      {showLegend ? <Legend slices={slices} /> : null}
    </div>
  );
}

/**
 * The ring itself.
 *
 * Every arc is drawn in the same dark green family as the rest of the product's charts, at
 * descending weights, so a reader can tell the slices apart in greyscale as well as in colour.
 * The first slice — the largest, by the caller's ordering — is the solid one.
 */
function Ring({
  slices,
  centre,
  summary,
}: {
  readonly slices: readonly DonutSlice[];
  readonly centre: ReactNode;
  readonly summary: string;
}) {
  let offset = 0;

  return (
    <div className="donut__ring">
      <svg className="donut__svg" viewBox="0 0 140 140" role="img" aria-label={summary}>
        <circle className="donut__track" cx="70" cy="70" r={RADIUS} />
        {slices.map((slice, index) => {
          const fraction = slice.fraction ?? 0;
          const drawn = (
            <circle
              key={slice.key}
              className={`donut__arc donut__arc--${String(Math.min(index + 1, 4))}`}
              cx="70"
              cy="70"
              r={RADIUS}
              strokeDasharray={`${String(fraction * CIRCUMFERENCE)} ${String(CIRCUMFERENCE)}`}
              strokeDashoffset={String(-offset * CIRCUMFERENCE)}
              transform="rotate(-90 70 70)"
            />
          );
          offset += fraction;
          return drawn;
        })}
      </svg>
      <p className="donut__centre">{centre}</p>
    </div>
  );
}

/**
 * The shares, as rows: a swatch, a label, the figure and its share.
 *
 * The swatch is `aria-hidden` because the label beside it already names the slice; a screen
 * reader announcing "green square" before every row would add six words and no information.
 */
function Legend({ slices }: { readonly slices: readonly DonutSlice[] }) {
  return (
    <ul className="donut__legend">
      {slices.map((slice, index) => (
        <li key={slice.key} className="donut__legend-row">
          <span
            className={
              slice.fraction === null || slice.fraction <= 0
                ? "donut__swatch donut__swatch--none"
                : `donut__swatch donut__swatch--${String(Math.min(index + 1, 4))}`
            }
            aria-hidden="true"
          />
          <span className="donut__legend-label">{slice.label}</span>
          <span className="donut__legend-value num">{slice.value}</span>
          <span className="donut__legend-share num">{slice.share ?? "\u2014"}</span>
        </li>
      ))}
    </ul>
  );
}
