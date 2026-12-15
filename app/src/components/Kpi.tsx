/**
 * The headline figures at the top of an analytical screen.
 *
 * ## Why this is a card and `.ui-stat` is a strip
 *
 * Both draw a label, a value and a scope sentence. They are different objects: `.ui-stats`
 * is *one* surface with hairline separators, used when four figures are four columns of
 * one total; `.ui-kpi` is a separate bordered card per figure, used when four figures are
 * four independent readings of four different things (liquidity, volume, fee, mechanism).
 * The mockups use the second shape at the top of Pool Detail, Planner, Intelligence and
 * Discover. Sharing one component for both would mean a `variant` prop that changes the
 * border, the radius, the padding and the gap — which is two components wearing one name.
 *
 * ## Why the scope sentence is a required prop
 *
 * A card showing `$2.81B` with no scope is the exact shape this product forbids: a reader
 * cannot tell whether the number is this page, this pool, or the whole network. There is no
 * branch here that omits the note, so a caller cannot forget it — the type will not compile.
 *
 * ## Why an absence renders as a sentence and not as an em dash
 *
 * In a dense table an em dash is right: the column already has a header saying what it
 * holds, and a dash is the shortest honest mark. In a headline card there is no column
 * header to lean on, so the card says what is missing in words — "Not reported" — and the
 * note beneath says why. A card whose value is `—` and whose note is "summed across the
 * pools on this page" would read as a figure that happens to be blank.
 */
import type { ReactNode } from "react";

/**
 * One figure, as the screen measured it.
 *
 * `value` is a preformatted string, not a number: every figure in this product is already
 * formatted by `core/format`, and a component that took a `number` would have to re-decide
 * the decimals, the currency and the absence rule — a second formatter that could disagree
 * with the first.
 */
export type Kpi = {
  /** The card's icon. Passed as a node so this module owns no icon set. */
  readonly icon?: ReactNode;
  readonly label: string;
  /** The figure, already formatted. `null` means absent, and `absent` says why. */
  readonly value: string | null;
  /** Why the value is absent. Required when `value` is null, ignored otherwise. */
  readonly absent?: string;
  /** What the figure covers: "pools shown", "this pool", "the 24h window". */
  readonly note: string;
  /**
   * The series this figure was read from, drawn as a `Sparkline`.
   *
   * The mockups put a trend glyph in every headline card, and it is the single element that
   * makes those rows read as a dashboard rather than as a list of numbers. It is a slot rather
   * than a `points` array because the component owns no chart: a caller with a real series
   * passes `<Sparkline points={…} />`, and a caller without one passes nothing and the card is
   * a labelled figure with its scope sentence. There is no branch here that draws a glyph from
   * no data.
   */
  readonly spark?: ReactNode;
  /**
   * `true` when the figure is a recorded instant rather than a quantity.
   *
   * A timestamp is not a measurement with a magnitude, and setting it in the display face at the
   * same size as a dollar figure makes it wrap into three lines in a 266px card — measured on Data
   * Coverage, where `2026-12-04T04:37:52.146Z` took three lines at 32px and one at 16px mono. The
   * mono face is also how every other instant in the product is set, so the card agrees with the
   * table beneath it.
   */
  readonly mono?: boolean;
};

/**
 * A row of KPI cards.
 *
 * The row is a grid with an `auto-fit` floor so four cards sit across at the desktop width
 * and stack on a phone without a breakpoint per count.
 */
export function KpiRow({ items }: { readonly items: readonly Kpi[] }) {
  if (items.length === 0) return null;

  return (
    <div className="ui-kpi-row">
      {items.map((item) => (
        <KpiCard key={item.label} item={item} />
      ))}
    </div>
  );
}

function KpiCard({ item }: { readonly item: Kpi }) {
  return (
    <div className="ui-kpi">
      {item.icon === undefined ? null : (
        <span className="ui-kpi__icon" aria-hidden="true">
          {item.icon}
        </span>
      )}
      <div className="ui-kpi__body">
        <p className="ui-kpi__label">{item.label}</p>
        <div className="ui-kpi__figure">
          {item.value === null ? (
            <p className="ui-kpi__value ui-kpi__value--missing">{item.absent ?? "Not reported"}</p>
          ) : (
            <p className={item.mono === true ? "ui-kpi__value ui-kpi__value--mono" : "ui-kpi__value"}>
              {item.value}
            </p>
          )}
          {item.spark === undefined ? null : (
            <span className="ui-kpi__spark" aria-hidden="true">
              {item.spark}
            </span>
          )}
        </div>
      </div>
      <p className="ui-kpi__note">{item.note}</p>
    </div>
  );
}
