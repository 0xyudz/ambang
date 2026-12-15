/**
 * The two pieces of markup a combobox is made of.
 *
 * ## Why the button and the list are separate components
 *
 * The combobox has two visual states — the closed control and the open list — and each is a block
 * of markup with its own ARIA. Held in the parent, the two together pushed the component past the
 * function-size limit, which is a lint rule standing in for "this function does more than one
 * thing". Split, each piece can be read as the thing it renders.
 *
 * ## Why the ids are passed in rather than derived here
 *
 * `aria-activedescendant` on the button is an id reference *into the list*, so the two elements
 * must agree on the same base id. Deriving it in each component would let a second `useId()` call
 * drift from the first and silently break the pointer.
 */

export type ComboboxIds = {
  readonly label: string;
  readonly button: string;
  readonly listbox: string;
  readonly option: (index: number) => string;
};

export type ComboboxOption = {
  readonly value: string;
  readonly label: string;
};

/** What the button needs: its ids, its words, where the highlight is, and its handlers. */
export type ButtonProps = {
  readonly ids: ComboboxIds;
  readonly label: string;
  readonly displayText: string;
  readonly isOpen: boolean;
  readonly highlightedIndex: number;
  readonly onToggle: () => void;
  readonly onKeyDown: (event: React.KeyboardEvent) => void;
  readonly buttonRef: React.RefObject<HTMLButtonElement | null>;
};

/**
 * The closed control.
 *
 * `aria-labelledby` rather than a bare `id`: the visible `<label>` is the subject of the control,
 * and pointing at it keeps the button's name identical to the words on screen. The listbox
 * carries the same reference, so a reader entering the list is told the same subject.
 */
export function ComboboxButton({
  ids,
  label,
  displayText,
  isOpen,
  highlightedIndex,
  onToggle,
  onKeyDown,
  buttonRef,
}: ButtonProps) {
  return (
    <>
      <label className="combobox-label" id={ids.label} htmlFor={ids.button}>
        {label}
      </label>
      <button
        ref={buttonRef}
        id={ids.button}
        className="combobox-button"
        onClick={onToggle}
        onKeyDown={onKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? ids.listbox : undefined}
        aria-labelledby={ids.label}
        aria-activedescendant={activeDescendant(isOpen, highlightedIndex, ids.option)}
        type="button"
      >
        <span className="combobox-button__text">{displayText}</span>
        <span className="combobox-button__icon" aria-hidden="true">
          ▾
        </span>
      </button>
    </>
  );
}

/**
 * The id of the option a screen reader should call active, or `undefined`.
 *
 * `undefined` when the list is closed (nothing is active) or when no option is highlighted
 * (`-1`). Pointing at an id that does not exist would be worse than pointing at nothing: a reader
 * would be told the active option is a phantom.
 */
function activeDescendant(
  isOpen: boolean,
  highlightedIndex: number,
  optionId: (index: number) => string,
): string | undefined {
  if (!isOpen || highlightedIndex < 0) return undefined;
  return optionId(highlightedIndex);
}

/** What the list needs: its ids, the options, and where the highlight and selection are. */
export type ListProps = {
  readonly ids: ComboboxIds;
  readonly options: readonly ComboboxOption[];
  readonly value: string;
  readonly highlightedIndex: number;
  readonly listRef: React.RefObject<HTMLUListElement | null>;
  readonly onSelect: (value: string) => void;
  readonly onHighlight: (index: number) => void;
};

/**
 * The open list.
 *
 * Every option carries an `id`, because `aria-activedescendant` is an id reference and an option
 * without one cannot be pointed at. The index is safe as part of the id because the list is fully
 * re-rendered from `options` and is never reordered independently of it.
 */
export function ComboboxList({
  ids,
  options,
  value,
  highlightedIndex,
  listRef,
  onSelect,
  onHighlight,
}: ListProps) {
  return (
    <ul
      ref={listRef}
      id={ids.listbox}
      className="combobox-listbox"
      role="listbox"
      aria-labelledby={ids.label}
    >
      {options.map((option, index) => (
        <li
          key={option.value}
          id={ids.option(index)}
          role="option"
          aria-selected={value === option.value}
          className={optionClass(value === option.value, highlightedIndex === index)}
          onClick={() => onSelect(option.value)}
          onMouseEnter={() => onHighlight(index)}
        >
          {option.label}
        </li>
      ))}
    </ul>
  );
}

/** The option's classes, assembled once so the two flags cannot disagree. */
function optionClass(selected: boolean, highlighted: boolean): string {
  const classes = ["combobox-option"];
  if (selected) classes.push("combobox-option--selected");
  if (highlighted) classes.push("combobox-option--highlighted");
  return classes.join(" ");
}
