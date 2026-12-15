/**
 * The pool chooser on the Strategy Autopsy page.
 *
 * ## Why a `<select>` and not the Research page's combobox
 *
 * The Research landing page's picker filters as you type, because it is choosing among the
 * whole catalogue. This one is choosing a *subject to analyse* and appears only when the reader
 * arrived with no link at all, so the list is short and a native `<select>` gives keyboard
 * navigation and screen-reader announcement without any of the combobox's state.
 *
 * ## Why an empty option is required
 *
 * `value=""` is the placeholder, and the change handler ignores it. Without the empty option
 * React would render the select with no selection and the browser would show the first pool,
 * which reads as "this pool is already chosen" — and choosing it would require re-selecting the
 * option already displayed, which fires no change event.
 */
import type { DiscoverRow } from "../discover/discover-rows.js";

export function PoolPicker({
  rows,
  onSelect,
}: {
  readonly rows: readonly DiscoverRow[];
  readonly onSelect: (pool: string) => void;
}) {
  return (
    <div className="research-pool-selector">
      <label className="ui-field">
        <span>Select a pool</span>
        <select
          className="ui-select"
          value=""
          onChange={(event) => {
            if (event.target.value !== "") onSelect(event.target.value);
          }}
        >
          <option value="">— Choose a pool —</option>
          {rows.map((candidate) => (
            <option key={candidate.entry.pool} value={candidate.entry.pool}>
              {candidate.entry.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
