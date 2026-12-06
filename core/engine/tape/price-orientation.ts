/**
 * Which side of a trade a USD price belongs to.
 *
 * ## The bug this exists to prevent
 *
 * `trades/range` returns two USD prices per trade, and they are prices of **two
 * different tokens**. Measured live on Orca SOL/USDC, 2026-12-03:
 *
 * ```
 * kind  from  to    price_from_in_usd  price_to_in_usd
 * buy   USDC  SOL   1.00041            68.7426
 * sell  SOL   USDC  68.7426            1.00138
 * ```
 *
 * The first tape recorder took `price_from_in_usd` for every row and built one
 * histogram from it. That put USDC's $1.00 into a series whose other rows were
 * SOL at $70, and the result is measurable: 50.54% of the recorded volume sat
 * below the day's candle low, and 0% of it could ever fall inside a band drawn
 * around SOL's price. The band was compared against two units at once.
 *
 * ## Why the decision is made from the token addresses, not from `kind`
 *
 * `kind` agrees with the addresses on every row measured — 6,000 of 6,000 across
 * both orientations — but it is a label about the *trade*, and the addresses are
 * the identity of the *assets*. Only one of those can be wrong in a way that
 * silently reverses a price. If a future response labelled a swap the other way,
 * address matching would still be right and `kind` would not.
 *
 * `kind` is therefore recorded for reference and never used to orient a price.
 *
 * ## Why an unresolved trade is dropped rather than guessed
 *
 * A row whose two addresses are neither the pool's base nor its quote is not a
 * trade in this pair, and a row where both match is a malformed one. Pricing
 * either would invent a number, so both return `"unresolved"` and the caller
 * counts them in `TapeExclusions.unresolved` rather than dropping them silently.
 */

/** Which side of the pair a trade's `price_from_in_usd` describes. */
export type TradeSide = "base" | "quote" | "unresolved";

/**
 * How many priced trades came from each side.
 *
 * Both counts exist so a recording can prove it exercised **both** orientations.
 * A tape whose quote count is zero was built from one direction only, which is
 * the shape the orientation bug produced, and a reader can see that from the file
 * without re-deriving it.
 */
export type OrientationTally = {
  readonly base: number;
  readonly quote: number;
};

export type OrientationAddresses = {
  readonly fromTokenAddress: string | null;
  readonly toTokenAddress: string | null;
  readonly baseMint: string | null;
  readonly quoteMint: string | null;
};

/**
 * `"base"` when the traded-in token is the pool's base, `"quote"` when it is the
 * quote, and `"unresolved"` when the row cannot be attributed to this pair.
 *
 * The two booleans are compared rather than tested in sequence: when both are
 * false the row belongs to another pair, and when both are true the pair's two
 * mints are the same address, which is not a pair at all. One comparison covers
 * both cases and neither can be silently folded into the other.
 */
export function tradeSide(input: OrientationAddresses): TradeSide {
  const { fromTokenAddress, toTokenAddress, baseMint, quoteMint } = input;
  if (baseMint === null || quoteMint === null) return "unresolved";
  if (fromTokenAddress === null || toTokenAddress === null) return "unresolved";

  const fromIsBase = fromTokenAddress === baseMint;
  const fromIsQuote = fromTokenAddress === quoteMint;
  if (fromIsBase === fromIsQuote) return "unresolved";

  return fromIsBase ? "base" : "quote";
}

export type TradePrices = {
  readonly priceFromUsd: number | null;
  readonly priceToUsd: number | null;
  readonly side: TradeSide;
};

/**
 * The price of one **base** token, in USD, or `null` when the row cannot give one.
 *
 * A side of `"base"` means the trade sold the base token, so `price_from_in_usd`
 * is the base's price. A side of `"quote"` means it bought the base, so the base's
 * price is `price_to_in_usd`. Reading the wrong field returns the quote token's
 * price — $1.00 instead of $70 — which is the exact failure the histogram had.
 *
 * Zero and negative prices are refused here rather than filtered later, because a
 * `0` would land in the first bucket and look like a real observation at the
 * bottom of the range.
 */
export function basePriceUsd(input: TradePrices): number | null {
  if (input.side === "unresolved") return null;

  const raw = input.side === "base" ? input.priceFromUsd : input.priceToUsd;
  if (raw === null || !Number.isFinite(raw) || raw <= 0) return null;

  return raw;
}

/** Counts the priced trades by side. Unresolved rows never reach this function. */
export function tallySides(sides: readonly ("base" | "quote")[]): OrientationTally {
  let base = 0;
  let quote = 0;

  for (const side of sides) {
    if (side === "base") base += 1;
    else quote += 1;
  }

  return { base, quote };
}
