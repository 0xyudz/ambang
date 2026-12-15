/**
 * The tokenized-stock catalogue: every RWA issuer's Solana mints, in one list.
 *
 * ## Why this exists
 *
 * The provider's *rankings* carry tokenized stocks — measured: `LPCX / SPCX` and
 * `SI / NVDAx` both appear in the current pages. But a pool record publishes six token
 * attributes and none of them is an asset class, so nothing in the record says "this
 * side is a stock". A filter that guessed from the ticker would classify `ZKCOIN` and
 * `ROBOTAXI` as equities; a filter hardcoded to three addresses finds almost nothing.
 * The honest source is the provider's own RWA catalogue, which names 1432 Solana mints
 * across 14 issuers.
 *
 * ## Why the issuer fan-out and not `/rwas/list`
 *
 * `/rwas/list` answers in one call with 1913 assets, but each row carries only `id`,
 * `symbol`, `name` and `asset_type` — no `platforms`, so no Solana address. Joining it
 * against `/coins/list?include_platform=true` matched 15 of 1913 ids: the RWA catalogue
 * and the coin catalogue do not share identifiers. So address-exact wrappers only come
 * from one read per issuer. `/rwas/issuers/list` also ignores `tokens=true` (measured:
 * identical 1768-byte body), so the list cannot carry the wrappers itself.
 *
 * ## Why the fan-out is bounded at 16
 *
 * Measured through the bridge's own 2-requests-per-second limiter: 35 calls take
 * ~17.6s cold. The limiter paces every call anyway, so the bound is not what sets the
 * wall clock — it is what stops 34 simultaneous sockets from tripping the provider's
 * own per-second limit, which would turn one catalogue read into a burst of 429s. The
 * bridge caches the result for an hour, so this cost is paid once per process, not
 * once per reader.
 *
 * ## Why an issuer that fails is skipped, and why zero is fatal
 *
 * One issuer timing out must not cost the reader the other 1431 mints: a partial
 * catalogue is still a true catalogue, every address in it is a real tokenized stock,
 * and `issuersRead` travels with it so a short list is visibly short. But a catalogue
 * with *no* issuers read is not a short list, it is a failure — and reporting it as an
 * empty catalogue would tell the reader "no live pool holds a tokenized stock", a claim
 * about the market manufactured from a network fault. So that case throws.
 *
 * ## Why the address is the mint and not the pool
 *
 * A stock can be paired against SOL, USDC or anything else, and the same stock trades
 * in several pools. Matching by pool address would only recognise the exact pools this
 * deployment happened to commit, which is the defect this replaces.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { getRwaIssuer, getRwaIssuers } from "../adapters/coingecko/endpoints/rwa-issuers.js";
import type { RwaIssuerRow, RwaTokenRow } from "../adapters/coingecko/endpoints/rwa-issuers.js";
import { UpstreamFailure } from "../adapters/coingecko/provider-error.js";

/** How many issuer reads may be in flight at once. See the note above. */
export const ISSUER_CONCURRENCY = 16;

/** The chain whose mints a pool record can carry. */
export const CATALOGUE_CHAIN = "solana";

/** One tokenized stock, as the browser needs it to recognise a live row. */
export type StockToken = {
  /** The Solana mint, which is what a pool record carries. */
  readonly address: string;
  readonly symbol: string;
  readonly name: string;
  /** Which issuer's wrapper this is. Two issuers can wrap the same asset. */
  readonly issuer: string;
};

export type StockCatalogue = {
  readonly tokens: readonly StockToken[];
  /** Issuers actually read, so a partial catalogue is visibly partial. */
  readonly issuersRead: number;
  readonly issuersTotal: number;
};

/**
 * Reads every issuer and flattens their Solana mints into one list.
 *
 * The order is the provider's, not sorted: a caller matches by address, and sorting
 * 1432 rows on every read would cost more than it tells anyone.
 */
export async function fetchStockCatalogue(client: ApiClient): Promise<StockCatalogue> {
  const issuers = await getRwaIssuers(client);
  if (!issuers.ok) {
    throw new UpstreamFailure(
      `fetchStockCatalogue: the issuer list failed with status ` +
        `${String(issuers.status)}: ${issuers.error}`,
      issuers.status,
      issuers.providerError ?? null,
    );
  }

  const rows = await readIssuers(client, issuers.data);
  return assemble(rows, issuers.data);
}

/**
 * One issuer's token rows, or `null` when that issuer could not be read.
 *
 * `null` rather than `[]` so "this issuer failed" stays distinguishable from "this
 * issuer wraps nothing on Solana" — both would otherwise look like an issuer that
 * contributed no mints.
 */
async function readIssuers(
  client: ApiClient,
  issuers: readonly RwaIssuerRow[],
): Promise<readonly (readonly RwaTokenRow[] | null)[]> {
  const results: (readonly RwaTokenRow[] | null)[] = [];
  let next = 0;

  const worker = async (): Promise<void> => {
    while (next < issuers.length) {
      const index = next;
      next += 1;
      const issuer = issuers[index];
      results[index] = issuer === undefined ? null : await readIssuer(client, issuer.id);
    }
  };

  await Promise.all(Array.from({ length: Math.min(ISSUER_CONCURRENCY, issuers.length) }, worker));
  return results;
}

async function readIssuer(client: ApiClient, id: string): Promise<readonly RwaTokenRow[] | null> {
  try {
    const result = await getRwaIssuer(client, id);
    return result.ok ? result.data : null;
  } catch {
    return null;
  }
}

/**
 * The catalogue from one read per issuer, or a throw when none could be read.
 *
 * A single pass with one `seen` set: a `Set` rebuilt per issuer would be quadratic over
 * 1432 rows, and the first row for a repeated mint is kept because two issuers listing
 * the same address means the provider published a duplicate, not that either is wrong.
 */
function assemble(
  rows: readonly (readonly RwaTokenRow[] | null)[],
  issuers: readonly RwaIssuerRow[],
): StockCatalogue {
  const tokens: StockToken[] = [];
  const seen = new Set<string>();
  let issuersRead = 0;

  for (const [index, issuerRows] of rows.entries()) {
    if (issuerRows === null) continue;
    issuersRead += 1;
    const issuer = issuers[index]?.name ?? "an unnamed issuer";
    collect(issuerRows, issuer, seen, tokens);
  }

  if (issuersRead === 0) {
    throw new UpstreamFailure(
      "fetchStockCatalogue: no issuer could be read, so there is no catalogue to report.",
      0,
      null,
    );
  }

  return { tokens, issuersRead, issuersTotal: issuers.length };
}

/** Appends one issuer's Solana mints, keeping the first row for a repeated address. */
function collect(
  rows: readonly RwaTokenRow[],
  issuer: string,
  seen: Set<string>,
  into: StockToken[],
): void {
  for (const row of rows) {
    const address = row.platforms[CATALOGUE_CHAIN];
    if (address === undefined || seen.has(address)) continue;
    seen.add(address);
    into.push({ address, symbol: row.symbol, name: row.name ?? row.symbol, issuer });
  }
}
