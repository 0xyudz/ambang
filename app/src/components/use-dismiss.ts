/**
 * Close a floating widget when the reader presses outside it.
 *
 * ## Why `pointerdown` and not `click`
 *
 * The list has to be gone *before* the press lands on whatever is underneath it. On `click`
 * the press would first open whatever it hit and only then close the list, so a reader
 * aiming at a link below an open list would trigger both.
 *
 * ## Why the listener exists only while open
 *
 * A closed combobox is on screen for the whole session, so an always-attached document
 * listener would be a permanent cost for a state that is usually false. The effect returns
 * immediately when closed and removes the listener when it closes, so nothing accumulates.
 */
import { useEffect } from "react";
import type { RefObject } from "react";

export function useDismiss(
  isOpen: boolean,
  close: () => void,
  buttonRef: RefObject<HTMLButtonElement | null>,
  listRef: RefObject<HTMLUListElement | null>,
): void {
  useEffect(() => {
    if (!isOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (buttonRef.current?.contains(target) === true) return;
      if (listRef.current?.contains(target) === true) return;
      close();
    };

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isOpen, close, buttonRef, listRef]);
}
