/**
 * The Basic / Advanced control: how much technical detail a screen shows.
 *
 * ## Why this is a real control and not a CSS class
 *
 * Two views of one page are a choice, and a choice has to be operable. A `details`
 * element or a class toggled by a stray click handler would either lose the selection
 * on every render or be invisible to a screen reader. This is a two-button group: each
 * button carries `aria-pressed`, the group is named, and the browser's own Tab order
 * reaches both. No arrow-key roving is needed because there is no `radiogroup` role
 * promising it.
 *
 * ## Why Basic is the default
 *
 * The default view is the one a reader who has not read the methodology can act on:
 * what this pool is, whether Ambang can simulate it, and what the two coverage scans
 * found. Advanced adds the evidence behind those sentences - the venue table, the
 * wrapper table, the snapshot list and the rule ids. Nothing honesty-critical is only
 * in Advanced: the capability, its reason, its rule id and every disclosure line render
 * in both, because a caveat behind a toggle is a caveat the reader will not meet.
 *
 * ## Why the state lives with the caller
 *
 * `PoolDetailPage` owns it, so a future screen can put the same control over its own
 * content without this component knowing what that content is. The component is the
 * control; the screen is the decision about what "detail" means.
 */

export type ViewMode = "basic" | "advanced";

const OPTIONS = [
  { mode: "basic", label: "Basic view" },
  { mode: "advanced", label: "Advanced view" },
] as const;

export function ViewToggle({
  mode,
  onChange,
  /** What the control is switching, for the group's accessible name. */
  label,
}: {
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
  readonly label: string;
}) {
  return (
    <div className="ui-segmented" role="group" aria-label={label}>
      {OPTIONS.map((option) => (
        <button
          key={option.mode}
          type="button"
          className="ui-segmented__option"
          aria-pressed={mode === option.mode}
          onClick={() => onChange(option.mode)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The sentence that tells a reader what the two views differ in.
 *
 * Printed beside the control rather than left to be discovered: "Advanced" that hides
 * something is only honest if the reader is told what it reveals.
 */
export const VIEW_HINT =
  "Basic shows what was recorded and what it means. Advanced adds the evidence tables, " +
  "the snapshot list and the rule ids.";
