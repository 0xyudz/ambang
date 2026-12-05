/**
 * Search, used to find which RWA an asset belongs to.
 *
 * https://docs.coingecko.com/reference/search-data
 *
 * ## Why search and not a direct lookup
 *
 * There is no endpoint that takes a coin id and returns its RWA. `/coins/{id}` carries
 * categories, including `Real World Assets (RWA)`, but not the RWA id — so the link has
 * to be established from the other side, and `/search` is the only call that returns
 * `rwas` at all.
 *
 * ## Why this result is a candidate list and not an answer
 *
 * Searching `SK Hynix` returns an ADR, a Korean listing and four leveraged ETFs. The
 * recorder therefore confirms a candidate by reading its `tokens` list and checking
 * that this coin id appears there. A name match alone would compare a wrapper against
 * the wrong underlying, which is a silently wrong number rather than a visible error.
 */
import type { ApiClient } from "../client.js";

/** One row of the response's `rwas` array, as the recorder reads it. */
export type RwaSearchRow = {
  readonly id: string;
  readonly name?: string;
  readonly symbol?: string;
  readonly asset_type?: string;
};

/**
 * Searches for RWAs matching a query.
 *
 * A failed search is an empty list rather than a throw: the caller is iterating
 * candidates, and "this query found nothing" is a legitimate outcome it already
 * handles.
 */
export async function searchRwa(client: ApiClient, query: string): Promise<readonly RwaSearchRow[]> {
  const result = await client.get("/search", { query });
  if (!result.ok) return [];

  return readRows(result.data);
}

function readRows(raw: unknown): readonly RwaSearchRow[] {
  if (typeof raw !== "object" || raw === null) return [];
  const rwas = (raw as { readonly rwas?: unknown }).rwas;
  if (!Array.isArray(rwas)) return [];

  return rwas.filter(isRow);
}

function isRow(value: unknown): value is RwaSearchRow {
  if (typeof value !== "object" || value === null) return false;
  const id = (value as { readonly id?: unknown }).id;
  return typeof id === "string" && id !== "";
}
