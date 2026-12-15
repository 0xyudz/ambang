/**
 * The four readings the sizing summary prints, as values rather than as markup.
 *
 * ## Why the absence branches live here and not in the JSX
 *
 * Each reading has a case where it cannot be stated, and each of those cases needs its own sentence.
 * Written inline, the nested conditionals put the card over the function-size budget and made the
 * one rule that matters — an absence is a sentence, never a dash — a separate chance to forget per
 * figure. Here each branch is a value a test can read.
 *
 * ## Why the bounds are the only pair that shares a reason
 *
 * When the width has no valid range, neither bound exists, and both cells print the same sentence:
 * the width is the thing that failed, not the lower price or the upper one. Every other reading
 * fails on its own terms — the window share needs candles, the pool share needs a reserve and a
 * typed amount — so each carries its own reason.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdPrice } from "../../../../core/format/usd.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { BoundsPreviewResult } from "./bounds-preview.js";
import type { SeriesWords } from "./sizing-subject.js";
import type { ShareReading } from "./share-reading.js";
import type { WidthContext } from "./width-context.js";

/** One figure in the summary: what it is, what it says, and how far it may be read. */
export type Reading = {
  readonly label: string;
  readonly value: string | null;
  /** Why there is no value. Required whenever `value` is `null`. */
  readonly absent?: string;
  /** The scope of the reading: what it covers, or the assumption behind it. */
  readonly note?: string;
};

/**
 * The two prices the range becomes, in the design sheet's "Price Range" slot.
 *
 * They sit under the width field rather than in the summary card because they *are* the width
 * field's output: the reader types `±10%` and these two prices are what that means. A summary card
 * that restated them would be the same two numbers twice, one column apart.
 */
export function boundsReadings(preview: BoundsPreviewResult): readonly Reading[] {
  if (!preview.ok) {
    return [
      { label: "Lower bound", value: null, absent: preview.reason },
      { label: "Upper bound", value: null, absent: preview.reason },
    ];
  }

  return [
    {
      label: "Lower bound",
      value: formatUsdPrice(preview.bounds.lower),
      note: "the price the range stops earning below",
    },
    {
      label: "Upper bound",
      value: formatUsdPrice(preview.bounds.upper),
      note: "the price the range stops earning above",
    },
  ];
}

/** The share of the window that sat inside the bounds, and the pool share. */
export function summaryReadings(
  inRange: WidthContext | null,
  share: ShareReading,
  words: SeriesWords = COMMITTED_WORDS,
): readonly Reading[] {
  return [insideReading(inRange, words), poolReading(share, words)];
}

function insideReading(inRange: WidthContext | null, words: SeriesWords): Reading {
  if (inRange === null) {
    return {
      label: "Inside the bounds",
      value: null,
      absent: "The share of the window inside these bounds cannot be computed.",
    };
  }

  return {
    label: "Inside the bounds",
    value: formatPctPoints(inRange.fractionInRange * 100, 0),
    note:
      `of the last ${inRange.days} ${words.units}, approximated from ${words.adjective} highs ` +
      "and lows",
  };
}

/**
 * The note under the pool share, which depends on whether the mechanism is known.
 *
 * On a committed file the mechanism is classified, and a concentrated pool's reserve includes
 * capital idle outside every active range — so dividing by it understates the earning share, and
 * the figure is a lower bound. A live record carries no mechanism classification at all, so the
 * note cannot say the pool is concentrated: it says what the share is measured against instead.
 */
function poolReading(share: ShareReading, words: SeriesWords): Reading {
  return {
    label: "Share of the pool",
    value: share.value,
    absent: share.absent,
    note: words.source === "live" ? liveShareNote : COMMITTED_SHARE_NOTE,
  };
}

const COMMITTED_SHARE_NOTE =
  "a lower bound: a concentrated pool holds idle capital at the current price";

const liveShareNote =
  "the position against the pool's whole reserve as the API reported it; a live reading carries " +
  "no mechanism classification, so this is not adjusted for capital held idle at the current price";
