/**
 * The wrapper-basis panel's rows and sentences, as data.
 *
 * ## Why the table is built here rather than in the component
 *
 * Every row carries a **spread against the cheapest counted wrapper**, and that figure
 * must be the same arithmetic the headline used. Building it beside the headline means
 * the two cannot disagree: a row that recomputed its own percentage against a different
 * denominator would make the table look like it contradicted the sentence above it.
 *
 * ## Why the reader's own wrapper is marked rather than moved to the top
 *
 * The rows are ordered by price, because that is the question — where does this wrapper
 * sit among its siblings — and reordering to put the reader's own first would destroy the
 * ranking that makes the list readable. It is marked instead.
 *
 * ## Why the loading, empty and error states produce lines too
 *
 * A panel that renders nothing while loading, and nothing when no scan exists, is
 * indistinguishable from one that measured and found the wrappers agree. Each state gets a
 * sentence, so the reader always knows which of the three they are looking at.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdCompact, formatUsdPrice } from "../../../../core/format/usd.js";
import {
  BASIS_DISCLOSURE,
  BASIS_HEADING,
  BASIS_LEDE,
  basisCoverageLine,
  basisRangeLine,
  basisVerdict,
} from "../../../../core/format/basis-copy.js";
import type { WrapperBasis, WrapperQuote } from "../../../../core/types/wrapper-basis.js";
import type { WrapperBasisState } from "./useWrapperBasis.js";

/** One wrapper, as a row the reader can check against the file. */
export type BasisRow = {
  readonly key: string;
  readonly symbol: string;
  readonly issuer: string;
  readonly price: string;
  /** This wrapper's price against the cheapest counted one, or `—`. */
  readonly spread: string;
  /**
   * The same figure `spread` formats, as a number, for a bar whose length is the spread.
   *
   * ## Why the number travels beside the string
   *
   * The Intelligence dashboard draws the wrapper set as distribution bars, and a bar needs a
   * length. Recomputing `priceUsd / cheapest.priceUsd - 1` in the view would be a second copy of
   * the arithmetic that produced the headline — the failure this module's header exists to
   * prevent — so the one calculation produces both forms. `null` means exactly what the `—` in
   * `spread` means: the wrapper is not in the comparison, so it has no spread to draw.
   */
  readonly spreadPct: number | null;
  readonly volume: string;
  /** The wrapper this pool holds, so the row can be marked. */
  readonly isThisPool: boolean;
  /** `false` when the wrapper was excluded by the liquidity floor or had no price. */
  readonly counted: boolean;
};

export type BasisPanel = {
  readonly heading: string;
  /**
   * The framing, or `null` when there is nothing to frame.
   *
   * The lede says "this pool holds one of them", which is a claim about the pool. It is
   * only true once the scan has established that the pool's token resolved to a tokenized
   * asset, so a state that has not established it renders no lede rather than a lede the
   * reader would take as fact.
   */
  readonly lede: string | null;
  readonly lines: readonly {
    readonly key: string;
    readonly text: string;
    readonly kind: "finding" | "unavailable";
  }[];
  readonly rows: readonly BasisRow[];
  readonly rowsCaption: string;
  /**
   * The disclosure, or `null` when no figure is on screen.
   *
   * It opens "Both prices are the aggregated onchain tokenized market", which describes
   * two numbers. Printing it under a state that measured nothing would put a sentence
   * about prices under no prices.
   */
  readonly disclosure: string | null;
};

export function basisPanel(state: WrapperBasisState): BasisPanel {
  if (state.status === "loading") return pending();
  if (state.status === "error") return failed(state.message);
  if (state.status === "not-recorded") return notRecorded();

  return measured(state.reading);
}

function measured(reading: WrapperBasis): BasisPanel {
  return {
    heading: BASIS_HEADING,
    // The lede asserts "this pool holds one of them". That is a fact only once the
    // pool's token resolved to a tokenized asset, so the reason that says it did not
    // suppresses the framing instead of printing a claim the reading contradicts.
    lede: reading.unavailable === "not-a-tokenized-asset" ? null : BASIS_LEDE,
    lines: linesFor(reading),
    rows: reading.quotes.map((quote) => row(quote, reading)),
    rowsCaption: "Wrappers of the same asset, cheapest first",
    // The disclosure opens "Both prices are the aggregated onchain tokenized market",
    // so it needs prices on screen. With none, it would describe numbers that are not
    // there — the same failure as printing a figure with no rows behind it.
    disclosure: reading.quotes.length > 0 ? BASIS_DISCLOSURE : null,
  };
}

/**
 * The measured state's three sentences.
 *
 * The coverage line is dropped when the scan returned no wrappers at all, because
 * "0 of 0 wrappers cleared the floor; every wrapper is counted" is arithmetically true
 * and completely misleading: there is no wrapper set to describe. The verdict and the
 * range line already say what happened.
 */
function linesFor(reading: WrapperBasis): BasisPanel["lines"] {
  const verdict = {
    key: "basis-verdict",
    text: basisVerdict(reading),
    kind: reading.unavailable === null ? ("finding" as const) : ("unavailable" as const),
  };
  const range = {
    key: "basis-range",
    text: basisRangeLine(reading),
    kind: reading.countedCount >= 2 ? ("finding" as const) : ("unavailable" as const),
  };
  if (reading.quotes.length === 0) return [verdict, range];

  return [verdict, range, { key: "basis-coverage", text: basisCoverageLine(reading), kind: "finding" }];
}

function row(quote: WrapperQuote, reading: WrapperBasis): BasisRow {
  const spreadPct = spreadOf(quote, reading);

  return {
    key: quote.coinId,
    symbol: quote.symbol,
    issuer: quote.issuerName ?? quote.issuerId ?? "unlisted issuer",
    price: quote.priceUsd === null ? "\u2014" : formatUsdPrice(quote.priceUsd),
    spread: spreadPct === null ? "\u2014" : formatPctPoints(spreadPct, 2),
    spreadPct,
    volume: quote.volumeUsd === null ? "\u2014" : formatUsdCompact(quote.volumeUsd),
    isThisPool: quote.isThisPool,
    counted: quote.counted,
  };
}

/**
 * One row's spread against the cheapest counted wrapper, in percentage points, or `null`.
 *
 * `null` rather than `0` when the row was excluded: an excluded wrapper is not "equal to the
 * cheapest", it is not in the comparison at all, and a zero would put a number in the table that
 * the arithmetic never produced. The caller prints `—` for the same reason.
 */
function spreadOf(quote: WrapperQuote, reading: WrapperBasis): number | null {
  const base = reading.cheapest?.priceUsd ?? null;
  if (!quote.counted || quote.priceUsd === null || base === null || !(base > 0)) return null;

  return (quote.priceUsd / base - 1) * 100;
}

function pending(): BasisPanel {
  return shell([
    { key: "basis-loading", text: "Reading the recorded wrappers for this asset…", kind: "unavailable" },
  ]);
}

function notRecorded(): BasisPanel {
  return shell([
    {
      key: "basis-absent",
      text:
        "No wrapper scan covers this pool. The catalogue holds one scan per tokenized asset, " +
        "so a pool whose token is not a tokenized stock is expected to have none — and this " +
        "panel cannot tell that case apart from a scan that has not been recorded yet. Either " +
        "way, nothing about this pool's unit of account was measured here. Run " +
        "`npm run basis -- <pool>` to record a scan.",
      kind: "unavailable",
    },
  ]);
}

function failed(message: string): BasisPanel {
  return shell([
    {
      key: "basis-error",
      text:
        `Not measured: the recorded wrappers could not be read (${message}). ` +
        "This is a problem loading the file, not a property of the position.",
      kind: "unavailable",
    },
  ]);
}

/**
 * The shell every non-measured state shares, so no state can render as blank.
 *
 * `lede` and `disclosure` are `null` here on purpose: both describe a set of measured
 * wrapper prices, and no non-measured state has any. The heading and one sentence are
 * what a state that measured nothing can honestly print.
 */
function shell(lines: BasisPanel["lines"]): BasisPanel {
  return {
    heading: BASIS_HEADING,
    lede: null,
    lines,
    rows: [],
    rowsCaption: "",
    disclosure: null,
  };
}
