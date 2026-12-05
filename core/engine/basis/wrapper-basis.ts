/**
 * Assembling one pool's wrapper-basis reading.
 *
 * ## Why this is a separate module from `wrapper-quote.ts`
 *
 * `wrapper-quote.ts` answers "what is this one wrapper worth against that one?".
 * This answers "what does the whole set say about the venue this position is in?",
 * which has its own failure modes: an asset with no sibling wrapper, a wrapper that
 * failed the liquidity floor, a catalogue that stopped at its page limit. Keeping
 * them apart means the per-quote rules are testable without building a whole scan,
 * and each file stays inside the size limit.
 *
 * ## Why the reading carries every quote
 *
 * The panel's table is the evidence for its sentence, and the sentence is one
 * subtraction. Storing only the answer would leave a reader unable to see which
 * wrappers were in the set, which one is theirs, and which were excluded. The
 * reading therefore returns the full ordered list, and the table renders it.
 *
 * ## Why `spreadPct` is not decomposed
 *
 * The exit panel deliberately reports one share rather than a model. The same rule
 * applies here: the basis is one ratio of two published prices, and splitting it
 * into "issuer premium" and "liquidity premium" would require assumptions this data
 * cannot support. One number, with its bound stated.
 */
import {
  basisUnavailable,
  isCounted,
  sortQuotes,
  spreadPctOf,
  type RawWrapperQuote,
} from "./wrapper-quote.js";
import type { WrapperBasis, WrapperQuote } from "../../types/wrapper-basis.js";

export type WrapperBasisInput = {
  /** The mint this pool holds, or `null` when the pool's tokens are unknown. */
  readonly thisMint: string | null;
  /** The coin id that mint resolved to, or `null` when it resolved to nothing. */
  readonly coinId: string | null;
  readonly rwaId: string | null;
  readonly rwaName: string | null;
  readonly rwaAssetType: string | null;
  readonly quotes: readonly RawWrapperQuote[];
  readonly minLiquidityUsd: number;
  readonly truncated: boolean;
};

/**
 * The four rows the reading is built from.
 *
 * Split out of `computeWrapperBasis` because finding them and deciding what they mean
 * are different jobs, and keeping them in one function pushed it past the complexity
 * budget with null-coalescing that is not itself interesting.
 */
type Selection = {
  readonly quotes: readonly WrapperQuote[];
  readonly counted: readonly WrapperQuote[];
  readonly thisWrapper: WrapperQuote | null;
  readonly cheapest: WrapperQuote | null;
  readonly dearest: WrapperQuote | null;
};

/**
 * The reading for one pool.
 *
 * Every numeric field is either a measured ratio or `null`. There is no path that
 * turns "we could not measure this" into a `0`, because a zero spread reads as "this
 * wrapper is priced exactly like its cheapest sibling" — the opposite of the truth
 * when the comparison simply never happened.
 */
export function computeWrapperBasis(input: WrapperBasisInput): WrapperBasis {
  const selection = select(input);
  const unavailable = basisUnavailable({
    hasCoin: input.coinId !== null,
    quoteCount: selection.quotes.length,
    thisCounted: selection.thisWrapper?.counted === true,
    countedCount: selection.counted.length,
  });

  return {
    rwaId: input.rwaId,
    rwaName: input.rwaName,
    rwaAssetType: input.rwaAssetType,
    coinId: input.coinId,
    coinSymbol: selection.thisWrapper?.symbol ?? null,
    thisWrapper: selection.thisWrapper,
    spreadPct: spreadWhenStated(unavailable, selection),
    cheapest: selection.cheapest,
    dearest: selection.dearest,
    quotes: selection.quotes,
    countedCount: selection.counted.length,
    minLiquidityUsd: input.minLiquidityUsd,
    truncated: input.truncated,
    unavailable,
  };
}

/** Cheapest first, then the five rows the reading is assembled from. */
function select(input: WrapperBasisInput): Selection {
  const quotes = sortQuotes(input.quotes).map((quote) => annotate(quote, input));
  const counted = quotes.filter((quote) => quote.counted);

  return {
    quotes,
    counted,
    thisWrapper: quotes.find((quote) => quote.isThisPool) ?? null,
    cheapest: counted[0] ?? null,
    dearest: counted[counted.length - 1] ?? null,
  };
}

/**
 * The spread, or `null` when a reason was given instead.
 *
 * Kept as its own function so the "no reason, no figure" rule reads as one line at the
 * call site rather than as a ternary around two null-coalescing expressions.
 */
function spreadWhenStated(
  unavailable: WrapperBasis["unavailable"],
  selection: Selection,
): number | null {
  if (unavailable !== null) return null;

  return spreadPctOf(selection.thisWrapper?.priceUsd ?? null, selection.cheapest?.priceUsd ?? null);
}

/** One quote, with the two facts that depend on the pool rather than on the quote. */
function annotate(quote: RawWrapperQuote, input: WrapperBasisInput): WrapperQuote {
  return {
    ...quote,
    isThisPool: input.thisMint !== null && quote.mint === input.thisMint,
    counted: isCounted(quote, input.minLiquidityUsd),
  };
}
