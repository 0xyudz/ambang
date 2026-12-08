import { describe, it, expect } from "vitest";

import { searchPools } from "../../../adapters/coingecko/endpoints/search.js";
import type { ApiClient, ApiResult, QueryParams } from "../../../adapters/coingecko/client.js";

/**
 * Pagination behaviour, against the finding that shaped it: `search/pools` has
 * no last-page marker, so a loop that hits its own ceiling must not claim it saw
 * everything.
 */

type Page = readonly { readonly id: string; readonly attributes?: unknown }[];

/** A client that serves `pages[page-1]` and records what it was asked for. */
function pagingClient(pages: readonly Page[]): {
  readonly client: ApiClient;
  readonly requests: number[];
} {
  const requests: number[] = [];

  const client: ApiClient = {
    get<T>(_path: string, params?: QueryParams): Promise<ApiResult<T>> {
      const page = Number(params?.page ?? 1);
      requests.push(page);
      const rows = pages[page - 1] ?? [];
      return Promise.resolve({ ok: true, status: 200, data: { data: rows } } as ApiResult<T>);
    },
  };

  return { client, requests };
}

function rows(prefix: string, count: number): Page {
  return Array.from({ length: count }, (_unused, index) => ({ id: `${prefix}_${String(index)}` }));
}

describe("an empty page is the only termination signal", () => {
  it("reports complete when a page comes back empty", async () => {
    const { client } = pagingClient([rows("a", 20), []]);
    const result = await searchPools(client, { query: "SOL", network: "solana", maxPages: 5 });

    expect(result.completeness.status).toBe("complete");
    expect(result.rows).toHaveLength(20);
    expect(result.completeness.pages).toBe(2);
  });

  it("reports an empty first page as complete, so 'no results' is a real answer", async () => {
    const { client } = pagingClient([[]]);
    const result = await searchPools(client, { query: "zzz", network: "solana", maxPages: 5 });

    expect(result.completeness.status).toBe("complete");
    expect(result.rows).toHaveLength(0);
  });
});

describe("hitting the page ceiling is incomplete, and says why", () => {
  it("reports incomplete when every page is full", async () => {
    // The measured live behaviour: page after page of 20 fresh rows, forever.
    const { client } = pagingClient([rows("a", 20), rows("b", 20), rows("c", 20)]);
    const result = await searchPools(client, { query: "SOL", network: "solana", maxPages: 3 });

    expect(result.completeness.status).toBe("incomplete");
    expect(result.completeness.reason).toContain("3-page ceiling");
  });

  it("keeps every row it did fetch rather than discarding a partial result", async () => {
    const { client } = pagingClient([rows("a", 20), rows("b", 20)]);
    const result = await searchPools(client, { query: "SOL", network: "solana", maxPages: 2 });

    expect(result.rows).toHaveLength(40);
  });

  it("fetches exactly maxPages pages and no more", async () => {
    const { client, requests } = pagingClient([rows("a", 20), rows("b", 20), rows("c", 20), rows("d", 20)]);
    await searchPools(client, { query: "SOL", network: "solana", maxPages: 2 });

    expect(requests).toEqual([1, 2]);
  });

  it("stops early when the API starts repeating itself", async () => {
    // A repeated page means further pages cannot add anything, so continuing
    // would spend quota for no new rows.
    const repeated = rows("same", 5);
    const { client, requests } = pagingClient([repeated, repeated, repeated]);
    const result = await searchPools(client, { query: "SOL", network: "solana", maxPages: 5 });

    expect(requests).toEqual([1, 2]);
    expect(result.rows).toHaveLength(5);
  });
});

describe("rows are de-duplicated by id", () => {
  it("does not return the same pool twice across pages", async () => {
    const { client } = pagingClient([
      [{ id: "solana_a" }, { id: "solana_b" }],
      [{ id: "solana_b" }, { id: "solana_c" }],
    ]);
    const result = await searchPools(client, { query: "SOL", network: "solana", maxPages: 2 });

    expect(result.rows.map((row) => row.id)).toEqual(["solana_a", "solana_b", "solana_c"]);
  });

  it("skips rows with no usable id rather than keying on undefined", async () => {
    const { client } = pagingClient([
      [{ id: "solana_a" }, { id: undefined as unknown as string }],
      [],
    ]);
    const result = await searchPools(client, { query: "SOL", network: "solana", maxPages: 3 });

    expect(result.rows).toHaveLength(1);
  });
});

describe("a failed page is an error, not an empty result", () => {
  it("throws rather than returning zero rows", async () => {
    // A caller that received `rows: []` plus a 429 would render "no such pool".
    const client: ApiClient = {
      get: <T,>() => Promise.resolve({ ok: false, status: 429, error: "rate limited" } as ApiResult<T>),
    };

    await expect(
      searchPools(client, { query: "SOL", network: "solana", maxPages: 2 }),
    ).rejects.toThrow(/status 429/);
  });
});

describe("the search request carries the right parameters", () => {
  it("sends the query, network and page", async () => {
    const seen: QueryParams[] = [];
    const client: ApiClient = {
      get<T>(_path: string, params?: QueryParams): Promise<ApiResult<T>> {
        seen.push(params ?? {});
        return Promise.resolve({ ok: true, status: 200, data: { data: [] } } as ApiResult<T>);
      },
    };

    await searchPools(client, { query: "SOL", network: "solana", maxPages: 1, includeDex: true });

    expect(seen[0]).toMatchObject({ query: "SOL", network: "solana", page: 1, include: "dex" });
  });
});
