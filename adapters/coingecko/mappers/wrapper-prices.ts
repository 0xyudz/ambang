/**
 * `/simple/price` JSON, merged onto the wrapper catalogue.
 *
 * ## Why the price map is a separate function from the merge
 *
 * The price response is keyed by coin id and carries nothing else. Reading it is one
 * concern; attaching it to a catalogue row and deciding what a missing entry means is
 * another. Splitting them means the merge can be tested against a hand-written map
 * without constructing an API response.
 *
 * ## Why a wrapper absent from the price response stays `null`
 *
 * The API silently omits ids it cannot price. That is not an error and must not
 * become `0`: a zero price would make the wrapper the cheapest by an enormous margin
 * and dominate the spread. `null` propagates as "not counted", which the panel prints
 * as an unpriced row.
 */
import type { RawWrapperQuote } from "../../../core/engine/basis/wrapper-quote.js";

/** One entry of the `/simple/price` response. */
type RawPriceEntry = {
  readonly usd?: unknown;
  readonly usd_24h_vol?: unknown;
};

/** coin id -> the two numbers the basis needs, or `null` where the API had none. */
export type WrapperPriceMap = ReadonlyMap<
  string,
  { readonly priceUsd: number | null; readonly volumeUsd: number | null }
>;

export function mapWrapperPrices(raw: unknown): WrapperPriceMap {
  const byId = new Map<string, { priceUsd: number | null; volumeUsd: number | null }>();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return byId;

  for (const [coinId, entry] of Object.entries(raw as Record<string, unknown>)) {
    const row = (typeof entry === "object" && entry !== null ? entry : {}) as RawPriceEntry;
    byId.set(coinId, {
      priceUsd: finiteOrNull(row.usd),
      volumeUsd: finiteOrNull(row.usd_24h_vol),
    });
  }

  return byId;
}

/**
 * Attaches prices to catalogue rows.
 *
 * A row whose id is missing from the map keeps `null` for both numbers, which is the
 * same state as a row the API returned without a `usd` field: unpriced. The two are
 * not distinguished because neither can anchor the comparison.
 */
export function mergePrices(
  quotes: readonly RawWrapperQuote[],
  prices: WrapperPriceMap,
): readonly RawWrapperQuote[] {
  return quotes.map((quote) => {
    const entry = prices.get(quote.coinId);
    return {
      ...quote,
      priceUsd: entry?.priceUsd ?? null,
      volumeUsd: entry?.volumeUsd ?? null,
    };
  });
}

/**
 * `undefined` and non-finite values become `null`, never `0`.
 *
 * `Number(undefined)` is `NaN`, and a `??` chain would have to be repeated at every
 * call site — which is how a `0` eventually gets typed somewhere it does not belong.
 */
function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
