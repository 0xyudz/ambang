/**
 * A ranked distribution, drawn as labelled bars.
 *
 * ## Why this is a component and not two copies of a `<ul>`
 *
 * The Intelligence dashboard draws one of these per card, and the Market Concentration
 * screen draws one for the exit routes. Both are the same object: a label, a track whose
 * length is the figure, and the figure printed at the end. Two copies would drift in the
 * way copies do — one would clamp a negative share and the other would draw it backwards —
 * and the drift would be invisible until somebody compared the two screens.
 *
 * ## Why a row with no share still renders
 *
 * An excluded wrapper, or a route with no denominator, is still a member of the set being
 * described. Dropping the row would make the set look smaller and more agreeing than it is,
 * so the row stays with an empty track and the value text says `—`. That is the same
 * statement the evidence table makes, which is the point: the bar and the row are one
 * measurement formatted twice.
 *
 * ## Why the bars are `aria-hidden`
 *
 * Each row prints its own label and its own formatted value as text. The track is the same
 * number drawn twice — once visually and once as the string beside it — so announcing the
 * drawing would read every figure twice. The text is the accessible version; the bar is
 * the fast one.
 */

/**
 * One row of a distribution.
 *
 * ## Why this type lives with the component and not with the dashboard
 *
 * It was `DashboardBar`, defined beside the dashboard card that first needed it. But Market
 * Concentration draws the same rows from an exit scan, and a shared component importing its
 * own prop type back out of one caller's page module is a dependency pointing the wrong way.
 * The shape is the component's; a caller that groups bars under a card names the alias.
 */
export type Bar = {
  readonly key: string;
  /** The short label drawn in the row. */
  readonly label: string;
  /**
   * The full text behind an abbreviated `label`, or `null` when the label is already complete.
   *
   * A bar's label column is about a hundred pixels wide, so a pool has to be identified by a
   * prefix of its address. The tooltip is where the unabbreviated identity goes, which is what
   * keeps the abbreviation a shortening rather than a substitution.
   */
  readonly hint: string | null;
  /** The formatted figure printed at the end of the row. */
  readonly value: string;
  /**
   * The bar's length, as a percentage of the row's own scale.
   *
   * `null` when the row is not in the comparison — an excluded wrapper, or a share with no
   * denominator. The row still renders, with an empty track, because dropping it would make the
   * set look smaller and more agreeing than it is.
   */
  readonly pct: number | null;
  /** `true` for the reader's own pool or wrapper, so it can be marked rather than moved. */
  readonly emphasis: boolean;
};

export function Bars({ bars }: { readonly bars: readonly Bar[] }) {
  if (bars.length === 0) return null;

  return (
    <ul className="dash-bars">
      {bars.map((bar) => (
        <li
          key={bar.key}
          className={bar.emphasis ? "dash-bars__row dash-bars__row--this" : "dash-bars__row"}
        >
          <span className="dash-bars__label" title={bar.hint ?? bar.label}>
            {bar.label}
          </span>
          <span className="dash-bars__track" aria-hidden="true">
            <span className="dash-bars__fill" style={{ width: `${String(clampPct(bar.pct))}%` }} />
          </span>
          <span className="dash-bars__value num">{bar.value}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A bar's width, clamped to the track.
 *
 * A negative spread is a real measurement — a wrapper cheaper than the cheapest counted one
 * cannot happen, but a negative share can if a reserve is malformed — and a negative width
 * would draw a bar backwards. Clamping keeps the drawing honest about the scale it is on
 * while the printed value still carries the sign.
 */
function clampPct(pct: number | null): number {
  if (pct === null || !Number.isFinite(pct)) return 0;

  return Math.min(100, Math.max(0, pct));
}
