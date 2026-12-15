/**
 * The "open the evidence" handoff from a dashboard card to the panel it summarised.
 *
 * ## Why this is a hook and not logic inside the card
 *
 * The affordance has to do two things at once: switch to the view that renders the evidence, and
 * move focus to the panel the card summarised. Only the component that owns the mode can do the
 * first, and only after the Advanced view has committed can anything find the second. Both halves
 * therefore live with the page that owns the mode, and the card is handed one function.
 *
 * ## Why the focus move waits for a frame
 *
 * The panel does not exist at the moment the card is clicked: it is rendered by the next pass,
 * after the mode has changed. `requestAnimationFrame` is the first point at which the Advanced
 * view has committed and the node is in the document, so it is the first point at which scrolling
 * to it and focusing it mean anything.
 *
 * ## Why the panel is found by id rather than through a ref map
 *
 * Four recorded panels and four withheld ones share one id space (`panel-<panelId>`), and a card
 * can point at any of the eight. A ref map would need every panel to register itself, which is a
 * second place to forget; a document lookup by the id the blocks already carry cannot miss one.
 *
 * ## Why a missing node is not an error
 *
 * If the lookup fails the reader is still in the Advanced view, looking at the evidence, which is
 * what they asked for. Throwing there would replace a slightly worse scroll position with a blank
 * page.
 */
import { useCallback } from "react";

import type { DashboardCard } from "./dashboard/dashboard-types.js";
import type { ViewMode } from "../../components/ViewToggle.js";

/** The id a card may name, non-null, so a caller cannot pass one that has no panel. */
export type EvidenceTarget = NonNullable<DashboardCard["detailId"]>;

export function useEvidenceOpener(
  onChange: (next: ViewMode) => void,
): (id: EvidenceTarget) => void {
  return useCallback(
    (id: EvidenceTarget) => {
      onChange("advanced");

      window.requestAnimationFrame(() => {
        const target = document.getElementById(`panel-${id}`);
        if (target === null) return;

        target.scrollIntoView({ block: "start" });
        target.focus({ preventScroll: true });
      });
    },
    [onChange],
  );
}
