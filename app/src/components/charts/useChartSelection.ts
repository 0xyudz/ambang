/**
 * The chart's state: which sample is selected, and what moves the selection.
 *
 * ## Why the state is in a hook
 *
 * Three things set the selection — the keyboard, the pointer, and losing focus — and
 * the rules they follow are pure functions in `chart-interaction.ts`. A hook is the
 * smallest thing that turns those rules into React state, and it keeps the drawing
 * component from mixing event wiring into geometry.
 *
 * ## Why `null` is a real state
 *
 * `null` means "nothing is being read". It is what the chart shows before the reader
 * touches it, and what it returns to when the pointer leaves or focus moves away. A
 * number left over from a previous hover would be a value the reader did not ask for,
 * sitting in the readout as if they had.
 */
import { useState } from "react";

import { indexAfterKey, indexAtPointer } from "./chart-interaction.js";

export type ChartSelection = {
  readonly selected: number | null;
  readonly onKeyDown: (event: React.KeyboardEvent<SVGSVGElement>, count: number) => void;
  readonly onPointerMove: (
    event: React.PointerEvent<SVGSVGElement>,
    xs: readonly number[],
  ) => void;
  readonly onLeave: () => void;
};

export function useChartSelection(): ChartSelection {
  const [selected, setSelected] = useState<number | null>(null);

  return {
    selected,
    onKeyDown: (event, count) => {
      const next = indexAfterKey(event.key, selected, count);
      if (next === null) return;

      event.preventDefault();
      setSelected(next);
    },
    onPointerMove: (event, xs) => {
      setSelected(indexAtPointer(event.clientX, event.currentTarget.getBoundingClientRect(), xs));
    },
    onLeave: () => setSelected(null),
  };
}
