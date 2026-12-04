/**
 * The width selector: which range the profile below is describing.
 *
 * ## Why the width became a control
 *
 * The grid still holds every width against every period — it is computed in full and
 * nothing about the engine changed. But the measurement is that the width axis is
 * monotone on every pool, so eleven columns of it made a picture whose only reading
 * was "wider". As a selector, the same data answers a better question: *for this
 * width, which period length would have hurt?*
 *
 * ## Why it is a `<select>` and not a row of buttons
 *
 * There are eleven configured widths and the list is data, not a fixed set. A row of
 * eleven buttons is a wall of numbers that wraps on a phone; a `<select>` is one
 * control whose options a keyboard user can reach with the arrow keys the platform
 * already implements, and whose current value a screen reader announces. The
 * product's other choices are links and inputs, not custom widgets.
 *
 * ## Why the reader's own width is marked in the label
 *
 * A reader arriving from a result page has a width in mind. Marking it in the option
 * text means the control says which one is theirs even after they have moved away to
 * compare, so they can always find their way back without remembering the number.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

export function WidthSelector({
  grid,
  selected,
  ownWidthPct,
  onChange,
}: {
  readonly grid: StabilityGrid;
  /** The width whose profile is drawn. */
  readonly selected: number;
  /** The width the reader arrived with, marked in the list. */
  readonly ownWidthPct: number;
  readonly onChange: (widthPct: number) => void;
}) {
  return (
    <div className="profile__selector">
      <label className="profile__selector-label" htmlFor="profile-width">
        Range width
      </label>
      <select
        id="profile-width"
        className="profile__select"
        value={String(selected)}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {grid.widthsPct.map((widthPct) => (
          <option key={widthPct} value={String(widthPct)}>
            ±{formatPctPoints(widthPct, 0)}
            {widthPct === ownWidthPct ? " (your position)" : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
