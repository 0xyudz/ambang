/**
 * Reading the `meta` block of a token OHLCV response.
 *
 * ## What this block is, and what it is not
 *
 * Measured live (2026-12-12): the response's top-level keys are exactly `data` and `meta`, and
 * `meta` carries `base` and `quote` — two token objects — and no pool. The reference page says the
 * candles come from "the most liquid pool of the token", so the source pool is chosen by the
 * provider and **not reported**. This module therefore reads the only attribution that exists, and
 * a caller must not present it as one.
 *
 * ## Why the quote symbol is context and never a unit
 *
 * Measured: SOL's series reported `quote: MONERO`/`XMR`, USDC's `quote: Stellar`, JUP's `quote: SOL`
 * — the quote asset of whichever pool was picked. Every returned close was USD regardless: SOL
 * closed at 57.785 while the SOL/USDC pool's own `base_token_price_usd` was 57.90, and
 * `currency=usd` (the default) produced byte-identical candles to omitting it.
 *
 * So `quoteSymbol` describes the source pool and is not the denomination of the numbers. Printing
 * it as a unit would label a USD series an XMR series, which is the single most damaging thing a
 * reader could do with this block.
 *
 * ## Why absent parts carry a reason rather than a blank
 *
 * A page that carried no `meta` is a real possibility — the field is documented but not guaranteed
 * — and an empty string would render as an empty cell with no explanation. `readText` gives each
 * missing part its own sentence naming the field.
 */
import type { Observed } from "../../../core/types/market-data.js";
import { readText } from "./market-fields.js";

/**
 * The source pool's two tokens, as the provider reported them.
 *
 * `quoteSymbol` is context, not a unit. See the header.
 */
export type TokenSeriesSource = {
  /** The token the series is about, as the provider names it. */
  readonly baseSymbol: Observed<string>;
  readonly baseAddress: Observed<string>;
  /** The other token in the source pool. Context, never the unit of the candles. */
  readonly quoteSymbol: Observed<string>;
  readonly quoteAddress: Observed<string>;
};

/**
 * Reads the `meta` block into four `Observed`s.
 *
 * ## Why this takes the `meta` block and not the whole response
 *
 * Because the block is the only part with anything to read. Taking the body would make every
 * caller pass `{ meta: … }` and would leave the function looking for a key it does not need; taking
 * the block means the caller hands over exactly the field it kept. `fetchTokenOhlcvRange` returns
 * the block from the last page it read, and this reads it.
 *
 * ## Why a caller cannot accidentally pass the body
 *
 * A body handed in here has no `base`/`quote` at its top level, so every field comes back absent
 * with a reason naming `meta.base.symbol` — visible on screen, not silent. That is the same
 * failure mode a genuinely missing `meta` produces, which is the correct answer for both.
 */
export function readTokenSeriesSource(meta: unknown): TokenSeriesSource {
  const block = asRecord(meta);
  const base = asRecord(block?.["base"]);
  const quote = asRecord(block?.["quote"]);

  return {
    baseSymbol: readText(base?.["symbol"], "meta.base.symbol"),
    baseAddress: readText(base?.["address"], "meta.base.address"),
    quoteSymbol: readText(quote?.["symbol"], "meta.quote.symbol"),
    quoteAddress: readText(quote?.["address"], "meta.quote.address"),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
