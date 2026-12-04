/**
 * The venue comparison panel's sentences, as data.
 *
 * ## Why this mirrors `resolution-lines.ts` rather than sharing it
 *
 * Both panels build lines for a component to render, but they answer different
 * questions and a shared module would have to know about both. This one is also
 * shaped by a harder constraint: it must be impossible to add a line that ranks a
 * venue, so the module exposes exactly three builders and no generic "add a line"
 * escape hatch.
 *
 * ## Why the loading and error states produce lines too
 *
 * A panel that renders nothing while loading, and nothing on failure, is
 * indistinguishable from a panel that measured and found no difference. Both states
 * get a sentence so the reader always knows which one they are looking at.
 */
import {
  comparisonDisclosure,
  comparisonLine,
  feeFactorLine,
  venueLine,
} from "../../../../core/format/venue-copy.js";
import type { VenueComparison } from "../../../../core/types/venue-comparison.js";
import type { VenueComparisonState } from "./useVenueComparison.js";

/** One line of the panel, with the kind the renderer keys on. */
export type VenueLine = {
  readonly key: string;
  readonly text: string;
  readonly kind: "finding" | "unavailable";
};

export type VenuePanel = {
  /** The venue rows: the reference first, then every other venue. */
  readonly rows: readonly VenueLine[];
  /** The header count, the fee decomposition and the disclosure. */
  readonly notes: readonly VenueLine[];
};

/**
 * Builds the panel from the loaded state.
 *
 * The reference row is always first and always present: it is the card's own run,
 * so it cannot be missing, and putting it first is what makes the other rows read
 * as comparisons against it rather than as an unordered list.
 */
export function venuePanel(state: VenueComparisonState): VenuePanel {
  if (state.status === "loading") return pending();
  if (state.status === "error") return failed(state.message);
  return loaded(state.comparison);
}

function pending(): VenuePanel {
  return {
    rows: [],
    notes: [{ key: "venues-loading", text: "Reading the rest of the catalogue…", kind: "unavailable" }],
  };
}

function failed(message: string): VenuePanel {
  return {
    rows: [],
    notes: [
      {
        key: "venues-error",
        text: `Not measured: the catalogue could not be read (${message}). This is a problem loading the page, not a property of the position.`,
        kind: "unavailable",
      },
    ],
  };
}

function loaded(comparison: VenueComparison): VenuePanel {
  return {
    rows: [
      { key: "venue-reference", text: venueLine(comparison.reference), kind: "finding" },
      ...comparison.others.map((run) => ({
        key: `venue-${run.poolAddress}`,
        text: venueLine(run),
        kind: run.kind === "compared" ? ("finding" as const) : ("unavailable" as const),
      })),
    ],
    notes: [
      { key: "venues-count", text: comparisonLine(comparison), kind: "finding" },
      { key: "venues-fee", text: feeFactorLine(comparison), kind: "finding" },
      { key: "venues-model", text: comparisonDisclosure(), kind: "finding" },
    ],
  };
}
