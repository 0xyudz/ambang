/**
 * The combobox's state machine: open, highlight, select, close.
 *
 * ## Why this is a hook and not part of the component
 *
 * The component was over the function-size limit, and the limit was telling the truth: it held
 * five pieces of state plus the markup that renders them. The state machine is a coherent thing
 * on its own — it is what "a combobox is open" means — and the markup is another. Split, the
 * component reads as what it renders and this reads as what it does.
 *
 * ## Why `useId()` lives here
 *
 * The ids are state the machine owns, not decoration: `aria-activedescendant` on the button is an
 * id reference into the list, so both elements must derive from the same base. Returning them
 * from the hook is what makes that guarantee structural rather than a convention two components
 * have to remember.
 */
import { useId, useRef, useState } from "react";

import { handleKey } from "./combobox-keys.js";
import { useDismiss } from "./use-dismiss.js";
import type { ComboboxIds, ComboboxOption } from "./ComboboxParts.js";

/** Everything the component needs to render, and nothing else. */
export type ComboboxState = {
  readonly ids: ComboboxIds;
  readonly isOpen: boolean;
  readonly highlightedIndex: number;
  readonly selectedOption: ComboboxOption | undefined;
  readonly buttonRef: React.RefObject<HTMLButtonElement | null>;
  readonly listRef: React.RefObject<HTMLUListElement | null>;
  readonly toggle: () => void;
  readonly onKeyDown: (event: React.KeyboardEvent) => void;
  readonly select: (value: string) => void;
  readonly highlight: (index: number) => void;
};

/** The setters and the data the transitions need, in one object so the hook takes one argument. */
type Machine = {
  readonly options: readonly ComboboxOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly isOpen: boolean;
  readonly highlightedIndex: number;
  readonly setIsOpen: (open: boolean) => void;
  readonly setHighlightedIndex: (index: number) => void;
};

export function useComboboxState(
  options: readonly ComboboxOption[],
  value: string,
  onChange: (value: string) => void,
): ComboboxState {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const ids = useComboboxIds();

  const transitions = useTransitions({
    options,
    value,
    onChange,
    isOpen,
    highlightedIndex,
    setIsOpen,
    setHighlightedIndex,
  });

  // A press outside the widget closes it, so a reader is never left with a list open over
  // content they are trying to read.
  useDismiss(isOpen, transitions.close, buttonRef, listRef);

  return {
    ids,
    isOpen,
    highlightedIndex,
    selectedOption: options.find((option) => option.value === value),
    buttonRef,
    listRef,
    toggle: transitions.toggle,
    onKeyDown: transitions.onKeyDown,
    select: transitions.select,
    highlight: setHighlightedIndex,
  };
}

/** The four transitions a combobox has, plus the key dispatch that invokes them. */
function useTransitions(machine: Machine) {
  const { options, value, onChange, isOpen, highlightedIndex, setIsOpen, setHighlightedIndex } =
    machine;

  const close = () => {
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const select = (optionValue: string) => {
    onChange(optionValue);
    close();
  };

  // Opening highlights the selected option when there is one, so a reader who opens the list to
  // change their mind starts where they currently are rather than at the top.
  const open = () => {
    const selectedIndex = options.findIndex((option) => option.value === value);
    setIsOpen(true);
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
  };

  const toggle = () => {
    if (isOpen) close();
    else open();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    handleKey(event, isOpen, open, {
      options,
      highlightedIndex,
      setHighlightedIndex,
      select,
      close,
    });
  };

  return { close, select, toggle, onKeyDown };
}

/**
 * The ids this instance owns, derived from `useId()`.
 *
 * A second combobox on one page provably cannot collide with the first, which is the whole of
 * §4.14's first limitation.
 */
function useComboboxIds(): ComboboxIds {
  const base = useId();
  return {
    label: `${base}-label`,
    button: `${base}-button`,
    listbox: `${base}-listbox`,
    option: (index: number) => `${base}-option-${String(index)}`,
  };
}
