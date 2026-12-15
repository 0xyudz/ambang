/**
 * Which committed pools match a token pair, and which pairs the catalogue holds.
 *
 * ## Why the pair is chosen from the catalogue rather than typed
 *
 * A typed ticker would have to be matched against display strings, and a display string
 * is exactly what this product refuses to treat as identity. The picker is built from the
 * pairs the catalogue actually records, so a pair offered is a pair that has at least one
 * pool behind it.
 *
 * ## Why a pair can still match only one pool
 *
 * Cross-venue comparison needs two pools, but the catalogue is a set of recordings rather
 * than a register of venues. A pair with one pool is offered — the reader learns that this
 * is what is recorded — and the comparison then says identity cannot be verified because
 * there is nothing to compare against. Hiding the pair would make the catalogue look
 * smaller than it is.
 */
import type { DiscoverRow } from "../discover/discover-rows.js";

export type TokenPair = {
  readonly base: string;
  readonly quote: string;
};

export type PairOption = TokenPair & {
  readonly count: number;
};

/** The tickers a row records, upper-cased, or `null` when it records fewer than two. */
function pairOf(row: DiscoverRow): TokenPair | null {
  const [first, second] = row.symbols;
  if (first === undefined || second === undefined) return null;
  return { base: first.toUpperCase(), quote: second.toUpperCase() };
}

/**
 * Unique token pairs in the committed catalogue, most-recorded first.
 *
 * Ties are broken alphabetically so the list is stable across runs: a picker that
 * reordered itself between two page loads would make a reader think the catalogue had
 * changed.
 */
export function uniquePairs(rows: readonly DiscoverRow[]): readonly PairOption[] {
  const counts = new Map<string, PairOption>();

  for (const row of rows) {
    const pair = pairOf(row);
    if (pair === null) continue;

    const key = `${pair.base}/${pair.quote}`;
    const existing = counts.get(key);
    counts.set(key, { ...pair, count: (existing?.count ?? 0) + 1 });
  }

  return [...counts.values()].sort(
    (left, right) =>
      right.count - left.count || `${left.base}/${left.quote}`.localeCompare(`${right.base}/${right.quote}`),
  );
}

/**
 * Pools whose recorded tickers match the pair, in either order.
 *
 * Either order, because a pool's own name may list the quote first — `USDC / SOL` and
 * `SOL / USDC` are the same pair. This is a *candidate* match: the tickers agreeing is
 * what makes two pools worth comparing, and whether they hold the same tokens is decided
 * separately, by mint.
 */
export function matchPoolsToPair(
  rows: readonly DiscoverRow[],
  pair: TokenPair,
): readonly DiscoverRow[] {
  const base = pair.base.toUpperCase();
  const quote = pair.quote.toUpperCase();

  return rows.filter((row) => {
    const recorded = pairOf(row);
    if (recorded === null) return false;
    return (
      (recorded.base === base && recorded.quote === quote) ||
      (recorded.base === quote && recorded.quote === base)
    );
  });
}
