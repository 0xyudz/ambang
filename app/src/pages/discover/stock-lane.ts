/**
 * The tokenized-stock lane, as the browser can know it.
 *
 * ## What the provider does and does not publish
 *
 * A pool record carries six token attributes: `address`, `name`, `symbol`, `decimals`,
 * `image_url`, `coingecko_coin_id`. There is no asset class, no category list and no
 * equity flag anywhere in it, so "is this pool a tokenized stock?" cannot be answered
 * from the ranking itself.
 *
 * What *can* be answered is the question the provider does publish an answer to: **is
 * either side of this pool a mint that appears in CoinGecko's own RWA catalogue?** That
 * catalogue names 1432 Solana mints across 14 issuers, and it is the same source the
 * reference analytics site uses. The match is exact, by address, against a list the
 * provider built — never a pattern over a ticker.
 *
 * ## Why not a ticker suffix
 *
 * `NVDAx` and `SPCXx` end in `x` and are equities; `ZKCOIN` and `ROBOTAXI` also contain
 * one and are memecoins from the same live sample. A heuristic that classified all four
 * as stocks would be wrong in both directions, and a reader could not tell which rows
 * were guessed.
 *
 * ## Why the catalogue is fetched rather than bundled
 *
 * It is 1432 addresses that change when an issuer deploys a new wrapper, and it costs 35
 * metered upstream reads to build — so it lives on the server, behind an hour-long cache,
 * and the browser asks for it once. Bundling a copy would mean a stock token deployed
 * after the build could never be recognised, and a list that silently goes stale is the
 * kind of claim this product refuses to make.
 *
 * ## Why "not fetched yet" is a third answer
 *
 * The lane cannot be decided before the catalogue arrives. So `assetClassOf` returns
 * `unknown` rather than `other` when there is no catalogue, and the surface says the
 * lane is still being read. Collapsing the two would present a failed request as the
 * finding "nothing here is a stock" — a claim about the market built out of a network
 * fault.
 */
import type { StockCatalogue } from "../../state/market-client.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** Which lane a row belongs to, once the catalogue is known. */
export type AssetClass = "stock" | "other";

/** The two lanes, plus the answer "the catalogue has not arrived". */
export type AssetVerdict = AssetClass | "unknown";

/** The two filter values, and the words the control uses for each. */
export const ASSET_LABELS: Readonly<Record<AssetClass, string>> = {
  stock: "Tokenized stock",
  other: "Not a tokenized stock",
};

/**
 * The addresses in the catalogue, as a lookup.
 *
 * Built once per catalogue rather than scanned per row: the ranking holds twenty rows
 * and the catalogue 1432 entries, so a `Set` turns a per-row search into a hash lookup.
 */
export function stockAddresses(catalogue: StockCatalogue | null): ReadonlySet<string> {
  if (catalogue === null) return new Set<string>();

  return new Set(catalogue.tokens.map((token) => token.address));
}

/**
 * Which lane one live row is in.
 *
 * Both token sides are checked, because a stock can be the base or the quote of a pair
 * and the pool record does not order them by importance. The match is the mint address
 * the provider's catalogue publishes — not the ticker, which a token chooses for itself.
 */
export function assetClassOf(
  record: MarketPoolRecord,
  addresses: ReadonlySet<string>,
): AssetVerdict {
  if (addresses.size === 0) return "unknown";

  return matches(record, addresses) ? "stock" : "other";
}

function matches(record: MarketPoolRecord, addresses: ReadonlySet<string>): boolean {
  return tokenAddresses(record).some((address) => addresses.has(address));
}

/**
 * The rows matching one lane, or every row when no lane is chosen.
 *
 * ## Why this filters locally while the reserve floor does not
 *
 * The provider has no asset-class parameter to send, so there is no upstream filter to
 * pass through. That makes this a filter over *the page already fetched*, which is a
 * weaker claim than the reserve floor's, and the panel says so in words rather than
 * letting the two controls look alike. It can only narrow what arrived; it cannot find a
 * stock pool the ranking did not return.
 *
 * ## Why an unknown lane keeps every row
 *
 * With no catalogue there is no basis to exclude anything. Keeping the rows and saying
 * the lane is unknown is honest; dropping them would turn "not fetched" into "not a
 * stock", and dropping them silently would look like an empty ranking.
 */
export function filterByAsset(
  records: readonly MarketPoolRecord[],
  lane: AssetClass | "",
  addresses: ReadonlySet<string>,
): readonly MarketPoolRecord[] {
  if (lane === "") return records;
  if (addresses.size === 0) return records;

  return records.filter((record) => assetClassOf(record, addresses) === lane);
}

/** Both sides' mint addresses, dropping any side the record does not carry. */
function tokenAddresses(record: MarketPoolRecord): readonly string[] {
  return [record.baseToken, record.quoteToken].flatMap((side) => {
    if (!side.present) return [];
    const address = side.value.address;
    return address === null || address === "" ? [] : [address];
  });
}
