/**
 * The words a token-series panel uses, kept out of the component so they can be tested.
 *
 * ## Why every sentence here names the difference from a pool series
 *
 * A reader reaches this panel from a **pool** page, so the default assumption is that the series
 * is that pool's. It is not. The candles come from whichever pool CoinGecko judged the token's
 * most liquid, and the response does not name it — so the panel has to say so before it shows a
 * number, not in a footnote.
 *
 * ## Why the coverage sentence reports the stop reason
 *
 * Same rule as the pool history panel: `target-reached` and `exhausted` mean the requested window
 * was covered, while `page-ceiling` and `no-progress` mean more may exist. A candle count printed
 * without that distinction would let a truncated series look complete.
 *
 * ## Why the tape counts are stated per direction and per venue
 *
 * The tape is the one part of this payload that *is* attributable — every row carries its own
 * pool and venue — so a count that ignored them would throw away the only attribution the
 * endpoint offers. The `unknown` count is printed separately rather than folded into either
 * direction: a row whose addresses name neither side is not evidence of a buy or a sell.
 */
import type { MarketErrorKind } from "../../state/market-client.js";
import type { TokenCoverage, TokenSourcePayload, TokenTapePayload } from "../../state/market-client.js";

/** One sentence per failure kind, each naming what the reader can do about it. */
export function tokenSeriesHeadline(kind: MarketErrorKind): string {
  if (kind === "unavailable") return "Token series are not available in this build.";
  if (kind === "invalid") return "This token's series could not be read.";
  if (kind === "network") return "The token-series read could not be reached.";

  return "The token-series read failed.";
}

/**
 * Why this panel is not the pool's own history, stated as one sentence.
 *
 * The reason travels in the payload (`seriesPoolReason`) rather than being written here, so the
 * sentence a reader sees is the one the server produced from the response it actually read. This
 * function only frames it.
 */
export function attributionNote(reason: string): string {
  return `These candles are not this pool's series. ${reason}`;
}

/**
 * The source block: the two tokens the provider named, and what the quote is.
 *
 * `quoteSymbol` is printed as *context* and explicitly not as a unit. Measured: SOL's series
 * reported `quote: MONERO` while its closes were USD, so a reader told "quoted in XMR" would
 * misread every figure on the panel.
 */
export function sourceNote(source: TokenSourcePayload): string {
  const base = source.baseSymbol.present ? source.baseSymbol.value : null;
  const quote = source.quoteSymbol.present ? source.quoteSymbol.value : null;

  if (base === null && quote === null) {
    return (
      "The provider did not name the tokens behind this series, so the panel cannot say which " +
      "pair these candles describe."
    );
  }

  const basePart = base === null ? "an unnamed token" : base;
  const quotePart =
    quote === null
      ? "a counterpart the provider did not name"
      : `${quote} — the source pool's quote asset, not the unit of these candles, which are in USD`;

  return `Series for ${basePart} against ${quotePart}.`;
}

/**
 * What the candle list covers.
 *
 * The stop reason is the load-bearing half. `stopReason` is a string on the wire, so this reads
 * the two values that mean "the window was covered" and treats everything else as "there may be
 * more" — the conservative direction, because understating coverage is recoverable and
 * overstating it is not.
 */
export function coverageNote(coverage: TokenCoverage): string {
  const candles = coverage.candles === 1 ? "1 candle" : `${String(coverage.candles)} candles`;
  const window =
    coverage.spanSeconds === null
      ? "no measurable span"
      : `${String(Math.round(coverage.spanSeconds / 86_400))} day(s) of span`;

  if (coverage.reachedRequestedWindow) {
    return (
      `${candles} over ${window} for a requested ${String(coverage.requestedDays)} day(s), from ` +
      `${String(coverage.pages)} page(s). The requested window was covered.`
    );
  }

  return (
    `${candles} over ${window} for a requested ${String(coverage.requestedDays)} day(s), from ` +
    `${String(coverage.pages)} page(s). More may exist: the walk stopped before reaching the ` +
    `start of the requested window.`
  );
}

/**
 * The tape in one sentence: how many rows, over how many venues, and in which directions.
 *
 * Returns `null` when there is nothing to count, so the caller prints the tape's own `reason`
 * instead. That is the distinction the payload carries: a tape that was not read has a sentence,
 * and a tape that was read and was empty has a different one.
 *
 * ## Why the stop reason is in the sentence
 *
 * Measured live: SOL, USDC and PREDICT each returned exactly 900 rows — the page ceiling — so the
 * ceiling is reached routinely rather than exceptionally. A count printed without saying so reads
 * as "this is the whole window", which is false: more rows exist and the walk stopped. The
 * sentence says the tape is the most recent slice and how many pages were read, so a truncated
 * tape cannot be mistaken for a complete one.
 */
export function tapeNote(tape: TokenTapePayload): string | null {
  if (!tape.trades.present) return null;

  const rows = tape.trades.value;
  if (rows.length === 0) return null;

  const buys = rows.filter((row) => row.direction === "buy").length;
  const sells = rows.filter((row) => row.direction === "sell").length;
  const unknown = rows.length - buys - sells;
  const venues = new Set(
    rows.flatMap((row) => (row.poolDex.present ? [row.poolDex.value] : [])),
  );

  const direction =
    unknown === 0
      ? `${String(buys)} buy(s) and ${String(sells)} sell(s)`
      : `${String(buys)} buy(s), ${String(sells)} sell(s) and ${String(unknown)} with no ` +
        "derivable direction";

  const window = tape.tradingPeriod === null ? "the provider's default window" : tape.tradingPeriod;
  const dropped =
    tape.dropped === 0 ? "" : ` ${String(tape.dropped)} row(s) were unreadable and are not counted.`;

  return (
    `${String(rows.length)} trade(s) across ${String(venues.size)} venue(s) over ${window}: ` +
    `${direction}.${dropped}${truncationNote(tape)}`
  );
}

/**
 * The sentence a truncated tape needs, or `""` when the walk reached the end.
 *
 * Only `page-ceiling` is truncation. `exhausted` and `no-progress` both mean the tape ended, and
 * `failed` never reaches here because a failed read has an absent list.
 */
function truncationNote(tape: TokenTapePayload): string {
  if (tape.stopReason !== "page-ceiling") return "";

  return (
    ` This is the most recent ${String(tape.pages)} page(s) of that window, not all of it: more ` +
    "trades exist and the read stopped at its page limit."
  );
}
