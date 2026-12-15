/**
 * A table's finished shape, drawn empty while the rows are read.
 *
 * ## Why this exists
 *
 * The live Discover panel rendered one line — "Reading the live ranking…" — where a table was
 * about to appear. Measured on a 1440px viewport, the line is 22px tall and the table it
 * resolves into is over 400px, so the page jumped by ~380px the moment the rows arrived: the
 * panel below it moved, and a reader who had started reading that panel lost their place. A
 * skeleton holds the space and says what is coming.
 *
 * ## Why the cells are empty and not dashes
 *
 * This is the rule the whole product is built on, applied to a placeholder. A skeleton that
 * printed `—` in every figure cell would render as a table of *missing measurements* — the exact
 * claim `formatMissing` exists to distinguish from "not read yet". The blocks carry no text at
 * all: they are `aria-hidden`, and the one sentence that is announced says the rows are being
 * read. Nothing in the skeleton can be mistaken for a value, a verdict or a failure.
 *
 * ## Why it is a table and not a list of bars
 *
 * The rows are the shape of the answer, and the shape is the information: a reader can see that
 * a header row, eight columns and ten rows are coming, so the arrival is a fill rather than a
 * redraw. It is also the only skeleton that can be sized without guessing — the column count is
 * a number this component is told.
 *
 * ## Why the animation is opt-out by construction
 *
 * There is none. `prefers-reduced-motion` is honoured globally for the loading dots, and a moving
 * skeleton would need its own exception for no gain: a static tinted block already reads as "not
 * content yet", which is what `trust.css` recorded when the Judge lab got the first one.
 */
export function TableSkeleton({
  rows,
  columns,
  label,
}: {
  /** How many body rows the resolved table usually has. */
  readonly rows: number;
  /** How many columns, including the row header. */
  readonly columns: number;
  /** What is being read, in a sentence. The only text in the skeleton. */
  readonly label: string;
}) {
  return (
    <div className="ui-skeleton" role="status">
      <p className="ui-skeleton__label">{label}</p>
      <div className="ui-skeleton__frame" aria-hidden="true">
        {Array.from({ length: rows + 1 }, (_, rowIndex) => (
          <div
            className={
              rowIndex === 0 ? "ui-skeleton__row ui-skeleton__row--head" : "ui-skeleton__row"
            }
            key={rowIndex}
          >
            {Array.from({ length: columns }, (_, columnIndex) => (
              <span className="ui-skeleton__cell" key={columnIndex} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
