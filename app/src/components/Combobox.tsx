/**
 * The pool combobox: an accessible select-only dropdown.
 *
 * ## What this component had to fix (E, carried from §4.14)
 *
 * §4.14 recorded three known limitations, and all three are accessibility defects rather than
 * cosmetic ones. They are fixed here because Tier 3 is the pass that owns this control:
 *
 *   1. **`id="pool-select"` was hard-coded**, so two comboboxes on one page would collide and the
 *      second would steal the first's label. Every id is now derived from `useId()`, which React
 *      guarantees unique per instance.
 *   2. **The listbox was not named.** `<label htmlFor>` pointed at the `<button>`, which labels
 *      the button but not the `role="listbox"` that opens beneath it. A screen reader entering
 *      the list heard "listbox" with no subject. The listbox now carries `aria-labelledby`
 *      pointing at the same visible label the button uses.
 *   3. **There was no `aria-activedescendant`**, so the highlighted option was conveyed by a CSS
 *      class only. A reader moving with the arrow keys was told nothing about which option they
 *      had moved onto — the most consequential gap of the three, because it is the one that makes
 *      Enter a guess.
 *
 * ## Why the listbox is a sibling and the button keeps focus
 *
 * This is the "select-only combobox" pattern: focus stays on the button and the *active option*
 * is announced through `aria-activedescendant`. Moving DOM focus into the list would require the
 * list to be focusable and would lose the button's `aria-expanded` relationship while the list is
 * open. Keeping focus put means Escape restores the reader to where they started with no extra
 * work, and there is no keyboard trap to escape.
 *
 * ## Why the highlight is also a non-colour cue
 *
 * `combobox.css` gives the highlighted option a left accent edge as well as a background change,
 * and the selected option a check glyph as well as a tone. That is §6.6's rule: colour is always
 * the second cue. Nothing here relies on the class alone, because `aria-selected` and
 * `aria-activedescendant` carry the same claims to a reader who cannot see either.
 *
 * ## Why this file is only markup
 *
 * The state machine is `use-combobox-state.ts`, the key map is `combobox-keys.ts`, the
 * outside-press listener is `use-dismiss.ts`, and the two blocks of markup are
 * `ComboboxParts.tsx`. What is left here is the one thing that genuinely belongs to a component:
 * which of the two parts to render, and with what.
 */
import { ComboboxButton, ComboboxList } from "./ComboboxParts.js";
import { useComboboxState } from "./use-combobox-state.js";
import type { ComboboxOption } from "./ComboboxParts.js";

export type { ComboboxOption };

export interface ComboboxProps {
  readonly label: string;
  readonly options: readonly ComboboxOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
}

export function Combobox({ label, options, value, onChange, placeholder }: ComboboxProps) {
  const state = useComboboxState(options, value, onChange);

  return (
    <div className="combobox-wrapper">
      <ComboboxButton
        ids={state.ids}
        label={label}
        displayText={displayTextOf(state.selectedOption, placeholder)}
        isOpen={state.isOpen}
        highlightedIndex={state.highlightedIndex}
        onToggle={state.toggle}
        onKeyDown={state.onKeyDown}
        buttonRef={state.buttonRef}
      />

      {state.isOpen ? (
        <ComboboxList
          ids={state.ids}
          options={options}
          value={value}
          highlightedIndex={state.highlightedIndex}
          listRef={state.listRef}
          onSelect={state.select}
          onHighlight={state.highlight}
        />
      ) : null}
    </div>
  );
}

/** The words on the closed control: the chosen option, or the placeholder. */
function displayTextOf(
  selectedOption: ComboboxOption | undefined,
  placeholder: string | undefined,
): string {
  if (selectedOption !== undefined) return selectedOption.label;
  return placeholder ?? "Select…";
}
