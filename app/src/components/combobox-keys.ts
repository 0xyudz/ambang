/**
 * The key map a select-only combobox must answer.
 *
 * ## Why this is a module and not a `switch` inside the component
 *
 * Every branch does the same two things — stop the browser's own handling, then move or
 * act — so a reader comparing them should see the whole map at once. As a chain of `case`
 * labels it sat in the middle of the component and pushed the component past the file-size
 * limit, which is a lint rule standing in for "this function does too much".
 *
 * Keeping the map here also means the keyboard contract can be asserted without mounting
 * anything: `KEY_HANDLERS` is a value, `handleKey` is a pure function, and `wrap` is
 * arithmetic.
 */

/** The state one key handler needs. Passed as one object to keep the handlers small. */
export type KeyContext = {
  readonly options: readonly { readonly value: string }[];
  readonly highlightedIndex: number;
  readonly setHighlightedIndex: (next: number) => void;
  readonly select: (value: string) => void;
  readonly close: () => void;
};

/** The keys that open a closed combobox. */
export const OPENS_ON: ReadonlySet<string> = new Set(["ArrowDown", "ArrowUp", "Enter", " "]);

/**
 * Wrap an index into `[0, length)`, so arrowing past either end continues from the other.
 *
 * An empty list yields `-1`, the "nothing highlighted" state the component already uses.
 * That is deliberate: a list with no options must not claim option zero is active.
 */
export function wrap(index: number, length: number): number {
  if (length === 0) return -1;
  return ((index % length) + length) % length;
}

/** The option at the highlighted index, or `undefined` when the index points at nothing. */
function optionAt(context: KeyContext) {
  return context.options[context.highlightedIndex];
}

/**
 * The key map.
 *
 * `Home` and `End` are here because a list of pools can be long enough that arrowing to its
 * end is the difference between usable and not. Space selects as Enter does, which is what
 * the ARIA authoring practices specify for a select-only combobox.
 */
export const KEY_HANDLERS: Readonly<Record<string, (context: KeyContext) => void>> = {
  ArrowDown: ({ options, highlightedIndex, setHighlightedIndex }) => {
    setHighlightedIndex(wrap(highlightedIndex + 1, options.length));
  },
  ArrowUp: ({ options, highlightedIndex, setHighlightedIndex }) => {
    setHighlightedIndex(wrap(highlightedIndex - 1, options.length));
  },
  Home: ({ setHighlightedIndex }) => {
    setHighlightedIndex(0);
  },
  End: ({ options, setHighlightedIndex }) => {
    setHighlightedIndex(Math.max(0, options.length - 1));
  },
  Enter: (context) => {
    const option = optionAt(context);
    if (option !== undefined) context.select(option.value);
  },
  " ": (context) => {
    const option = optionAt(context);
    if (option !== undefined) context.select(option.value);
  },
  Escape: ({ close }) => {
    close();
  },
  Tab: ({ close }) => {
    // Tab moves on; the list must not be left open behind the reader.
    close();
  },
};

/**
 * One keydown, resolved.
 *
 * A closed combobox only responds to the keys that open it; an open one defers to the map.
 * `Tab` is the one handled key that must **not** be cancelled — it is the reader leaving,
 * and swallowing it would trap focus in the widget, so the list is closed on the way out
 * instead.
 */
export function handleKey(
  event: { readonly key: string; preventDefault: () => void },
  isOpen: boolean,
  open: () => void,
  context: KeyContext,
): void {
  if (!isOpen) {
    if (!OPENS_ON.has(event.key)) return;
    event.preventDefault();
    open();
    return;
  }

  const handler = KEY_HANDLERS[event.key];
  if (handler === undefined) return;
  if (event.key !== "Tab") event.preventDefault();
  handler(context);
}
