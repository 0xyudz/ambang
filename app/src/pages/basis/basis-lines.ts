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
  readonly volume: string;
  /** The wrapper this pool holds, so the row can be marked. */
  readonly isThisPool: boolean;
  /** `false` when the wrapper was excluded by the liquidity floor or had no price. */
  readonly counted: boolean;
};

export type BasisPanel = {
  readonly heading: string;
  readonly lede: string;
  readonly lines: readonly {
    readonly key: string;
    readonly text: string;
    readonly kind: "finding" | "unavailable";
  }[];
  readonly rows: readonly BasisRow[];
  readonly rowsCaption: string;
  readonly disclosure: string;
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
    lede: BASIS_LEDE,
    lines: [
      {
        key: "basis-verdict",
        text: basisVerdict(reading),
        kind: reading.unavailable === null ? "finding" : "unavailable",
      },
      {
        key: "basis-range",
        text: basisRangeLine(reading),
        kind: reading.countedCount >= 2 ? "finding" : "unavailable",
      },
      { key: "basis-coverage", text: basisCoverageLine(reading), kind: "finding" },
    ],
    rows: reading.quotes.map((quote) => row(quote, reading)),
    rowsCaption: "Wrappers of the same asset, cheapest first",
    disclosure: BASIS_DISCLOSURE,
  };
}

function row(quote: WrapperQuote, reading: WrapperBasis): BasisRow {
  return {
    key: quote.coinId,
    symbol: quote.symbol,
    issuer: quote.issuerName ?? quote.issuerId ?? "unlisted issuer",
    price: quote.priceUsd === null ? "\u2014" : formatUsdPrice(quote.priceUsd),
    spread: spreadOf(quote, reading),
    volume: quote.volumeUsd === null ? "\u2014" : formatUsdCompact(quote.volumeUsd),
    isThisPool: quote.isThisPool,
    counted: quote.counted,
  };
}

/**
 * One row's spread against the cheapest counted wrapper.
 *
 * `—` rather than `0.0%` when the row was excluded: an excluded wrapper is not "equal to
 * the cheapest", it is not in the comparison at all, and printing `0.0%` for it would put
 * a number in the table that the arithmetic never produced.
 */
function spreadOf(quote: WrapperQuote, reading: WrapperBasis): string {
  const base = reading.cheapest?.priceUsd ?? null;
  if (!quote.counted || quote.priceUsd === null || base === null || !(base > 0)) return "\u2014";

  return formatPctPoints((quote.priceUsd / base - 1) * 100, 2);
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
        "No wrapper scan was recorded for this pool's asset, so whether its price is the " +
        "asset's price or one wrapper's price was not measured. Run `npm run basis -- <pool>` " +
        "to record it.",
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

/** The shell every non-measured state shares, so no state can render as blank. */
function shell(lines: BasisPanel["lines"]): BasisPanel {
  return {
    heading: BASIS_HEADING,
    lede: BASIS_LEDE,
    lines,
    rows: [],
    rowsCaption: "",
    disclosure: BASIS_DISCLOSURE,
  };
}
