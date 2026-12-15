/**
 * The RWA issuer endpoints: every issuer, and one issuer's wrappers.
 *
 * https://docs.coingecko.com/reference/rwas-issuers-list
 * https://docs.coingecko.com/reference/rwas-issuers-id
 *
 * ## Why these two and not `/rwas`
 *
 * There is no `/rwas` collection endpoint — measured: it answers `404` with
 * "Incorrect path". `/rwas/list` exists and returns 1913 asset ids, but its rows carry
 * `id`, `symbol`, `name` and `asset_type` and **no** `platforms` map, so it cannot be
 * joined to a Solana mint. `/coins/list?include_platform=true` does carry platforms,
 * and joining the two yields 15 ids out of 1913 — the RWA catalogue and the coin
 * catalogue do not share identifiers. So the only enumeration that produces
 * address-exact wrappers is this pair: the issuer list, then one read per issuer.
 *
 * ## Why the id is checked before it reaches a path
 *
 * The id comes from the provider's own list, not from a browser, so this is not an
 * injection fence against a caller. It is a fence against a malformed upstream row:
 * an id containing `/` or `?` would silently change which endpoint is called, and the
 * response would then be a different issuer's wrappers under this issuer's name.
 * `SLUG` has neither, so a valid id cannot alter the path.
 *
 * ## Why the token rows are parsed here rather than in a mapper
 *
 * `rwa-search.ts` already reads its own rows, for the reason given there: the payload
 * is consumed by one caller and the alternative is a mapper file whose only job is to
 * restate the provider's field names. The same holds here, and the row type below is
 * deliberately the *subset* the catalogue reads — `id`, `image`, `issuer_details` and
 * the other chains are dropped at this boundary rather than shipped onward.
 */
import type { ApiClient, ApiResult } from "../client.js";

/** One row of `/rwas/issuers/list`. */
export type RwaIssuerRow = {
  readonly id: string;
  readonly name: string;
};

/**
 * One wrapper, reduced to what the stock catalogue needs.
 *
 * `name` is `null` rather than the symbol when the provider omits it: a caller that
 * needs a display name can fall back, and a caller that wants to know whether the
 * provider published one can still tell.
 */
export type RwaTokenRow = {
  readonly symbol: string;
  readonly name: string | null;
  /** Chain slug to address. The catalogue reads one chain out of this map. */
  readonly platforms: Readonly<Record<string, string>>;
};

/** An id that cannot alter the request path. */
const SLUG = /^[a-z0-9-]{1,64}$/;

/**
 * Every issuer CoinGecko publishes. Measured at 34 rows, in ~0.5–0.9s.
 *
 * A failure is returned rather than swallowed: unlike a search, there is no useful
 * partial answer here. An empty issuer list would produce an empty catalogue, and an
 * empty catalogue would tell the reader "no live pool holds a tokenized stock" — a
 * claim about the market manufactured from a network fault.
 */
export async function getRwaIssuers(
  client: ApiClient,
): Promise<ApiResult<readonly RwaIssuerRow[]>> {
  const result = await client.get<unknown>("/rwas/issuers/list");
  if (!result.ok) return result;

  return { ...result, data: readIssuers(result.data) };
}

/**
 * One issuer's wrappers, with `tokens=true` because that is the whole point.
 *
 * Without the flag the response is issuer metadata only, so the call would cost a
 * credit and return nothing the catalogue can use.
 */
export async function getRwaIssuer(
  client: ApiClient,
  issuerId: string,
): Promise<ApiResult<readonly RwaTokenRow[]>> {
  if (!SLUG.test(issuerId)) {
    return { ok: false, status: 400, error: "rwa-issuers: the issuer id is not a slug." };
  }

  const result = await client.get<unknown>(`/rwas/issuers/${issuerId}`, { tokens: true });
  if (!result.ok) return result;

  return { ...result, data: readTokens(result.data) };
}

/** The issuer rows this module can use: an object with a non-empty string `id`. */
function readIssuers(raw: unknown): readonly RwaIssuerRow[] {
  if (!Array.isArray(raw)) return [];

  return raw.flatMap((row) => {
    const record = asRecord(row);
    const id = readString(record?.id);
    if (id === null || !SLUG.test(id)) return [];

    return [{ id, name: readString(record?.name) ?? id }];
  });
}

/**
 * The `tokens` array of one issuer response, filtered to rows with a symbol.
 *
 * A row with no symbol cannot be labelled in a table, and one with no `platforms`
 * object is not deployed on any chain — neither can be recognised in a pool record,
 * so both are dropped here rather than carried as rows that match nothing.
 */
function readTokens(raw: unknown): readonly RwaTokenRow[] {
  const tokens = asRecord(raw)?.tokens;
  if (!Array.isArray(tokens)) return [];

  return tokens.flatMap((row) => {
    const record = asRecord(row);
    const symbol = readString(record?.symbol);
    const platforms = readPlatforms(record?.platforms);
    if (symbol === null || platforms === null) return [];

    return [{ symbol, name: readString(record?.name), platforms }];
  });
}

/** A chain-to-address map with every non-string value dropped. */
function readPlatforms(raw: unknown): Readonly<Record<string, string>> | null {
  const record = asRecord(raw);
  if (record === null) return null;

  const platforms: Record<string, string> = {};
  for (const [chain, address] of Object.entries(record)) {
    if (typeof address === "string" && address !== "") platforms[chain] = address;
  }

  return platforms;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
