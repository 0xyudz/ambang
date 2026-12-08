/**
 * Cross-Venue Intelligence — unified comparison data loader.
 *
 * Loads all pools matching a token pair from both committed catalogue
 * and live market data, then structures them for comparison with explicit
 * comparability labels for each metric.
 *
 * ## Why comparability is explicit
 *
 * Missing data, incompatible units, or different observation windows mean
 * two pools cannot be directly compared for that metric. Comparability is
 * a property of the data, not the UI, and it travels with every metric.
 */

import { useCallback, useMemo, useState } from "react";
import { useDiscover } from "../discover/useDiscover.js";
import { fetchLivePool } from "../../state/market-client.js";
import type { DiscoverRow } from "../discover/discover-rows.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";

export type Comparability = "comparable" | "partial" | "unavailable";

export type ComparableMetric = {
  readonly label: string;
  readonly comparability: Comparability;
  readonly reason: string | null;
};

export type PoolComparison = {
  readonly committedRow: DiscoverRow | null;
  readonly liveRecord: MarketPoolRecord | null;
  readonly poolAddress: string;
  readonly dexName: string;
  readonly mechanism: string | null;
  readonly metrics: Readonly<Record<string, ComparableMetric & { value: string }>>;
};

export type CrossVenueState =
  | { readonly status: "idle" }
  | { readonly status: "selecting"; readonly pairs: readonly PairOption[] }
  | { readonly status: "loading"; readonly pair: TokenPair }
  | {
      readonly status: "ready";
      readonly pair: TokenPair;
      readonly pools: readonly PoolComparison[];
      readonly matchCount: number;
    }
  | { readonly status: "error"; readonly error: string };

export type TokenPair = {
  readonly base: string;
  readonly quote: string;
};

export type PairOption = {
  readonly base: string;
  readonly quote: string;
  readonly count: number;
};

export type CrossVenueData = {
  readonly state: CrossVenueState;
  readonly selectPair: (pair: TokenPair) => void;
};

/**
 * Extract unique token pairs from committed catalogue.
 */
function uniquePairs(rows: readonly DiscoverRow[]): PairOption[] {
  const pairs = new Map<string, number>();

  for (const row of rows) {
    if (row.symbols.length >= 2) {
      const key = `${row.symbols[0]}/${row.symbols[1]}`;
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
  }

  return Array.from(pairs.entries())
    .map(([pair, count]) => {
      const [base, quote] = pair.split("/");
      return { base: base ?? "", quote: quote ?? "", count };
    })
    .sort((a, b) => b.count - a.count);
}

/**
 * Match pools to a given token pair from both sources.
 */
function matchPoolsToPair(
  catalogueRows: readonly DiscoverRow[],
  pair: TokenPair,
): DiscoverRow[] {
  return catalogueRows.filter((row) => {
    if (row.symbols.length < 2) return false;
    return (
      (row.symbols[0].toUpperCase() === pair.base.toUpperCase() &&
        row.symbols[1].toUpperCase() === pair.quote.toUpperCase()) ||
      (row.symbols[1].toUpperCase() === pair.base.toUpperCase() &&
        row.symbols[0].toUpperCase() === pair.quote.toUpperCase())
    );
  });
}

/**
 * Assess comparability of two pools for a given metric.
 */
function assessComparability(
  metric: string,
  committed: DiscoverRow | null,
  live: MarketPoolRecord | null,
): ComparableMetric {
  // Both present: comparable
  if (committed !== null && live !== null) {
    return { comparability: "comparable", reason: null };
  }

  // Only committed (from snapshot): research only, no live baseline
  if (committed !== null && live === null) {
    return {
      comparability: "partial",
      reason: "Committed data only; live baseline unavailable for comparison",
    };
  }

  // Only live: cannot compare with committed
  if (committed === null && live !== null) {
    return {
      comparability: "partial",
      reason: "Live data only; no committed baseline for comparison",
    };
  }

  // Neither: unavailable
  return {
    comparability: "unavailable",
    reason: "Data not available from either source",
  };
}

export function useCrossVenueIntelligence(): CrossVenueData {
  const { rows } = useDiscover();
  const [state, setState] = useState<CrossVenueState>({ status: "idle" });

  const selectPair = useCallback(
    async (pair: TokenPair) => {
      setState({ status: "loading", pair });

      const committed = matchPoolsToPair(rows, pair);
      const comparisons: PoolComparison[] = [];

      // Load live data for each committed pool in parallel
      const liveResults = await Promise.allSettled(
        committed.map((row) => fetchLivePool(row.entry.pool)),
      );

      for (let i = 0; i < committed.length; i += 1) {
        const row = committed[i]!;
        const liveResult = liveResults[i];
        const liveRecord =
          liveResult.status === "fulfilled" && liveResult.value.ok
            ? liveResult.value.data
            : null;

        const dexName =
          row.entry.dex || liveRecord?.dex.present
            ? liveRecord?.dex.value ?? row.entry.dex ?? "Unknown"
            : "Unknown";

        const metrics: Record<string, ComparableMetric & { value: string }> = {
          liquidity: {
            label: "Liquidity (USD)",
            value:
              liveRecord?.liquidityUsd.present && liveRecord.liquidityUsd.value
                ? `$${Number(liveRecord.liquidityUsd.value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`
                : "—",
            ...assessComparability("liquidity", row, liveRecord),
          },
          volume24h: {
            label: "24h Volume (USD)",
            value:
              liveRecord?.volumeUsd24h.present && liveRecord.volumeUsd24h.value
                ? `$${Number(liveRecord.volumeUsd24h.value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`
                : "—",
            ...assessComparability("volume24h", row, liveRecord),
          },
          fee: {
            label: "Pool Fee",
            value:
              liveRecord?.poolFeePercentage.present &&
              liveRecord.poolFeePercentage.value
                ? `${liveRecord.poolFeePercentage.value}%`
                : "Not available on Solana",
            ...assessComparability("fee", row, liveRecord),
          },
          createdAt: {
            label: "Pool Created",
            value: liveRecord?.poolCreatedAt.present
              ? new Date(liveRecord.poolCreatedAt.value).toISOString().split("T")[0]!
              : "—",
            ...assessComparability("createdAt", row, liveRecord),
          },
          freshness: {
            label: "Data Freshness",
            value: liveRecord ? liveRecord.freshness.status : "unknown",
            comparability: "partial",
            reason: "Freshness differs by source; timestamps shown separately",
          },
        };

        comparisons.push({
          committedRow: row,
          liveRecord,
          poolAddress: row.entry.pool,
          dexName,
          mechanism: row.snapshot?.mechanism ?? null,
          metrics,
        });
      }

      setState({
        status: "ready",
        pair,
        pools: comparisons,
        matchCount: comparisons.length,
      });
    },
    [rows],
  );

  // Auto-populate pair options on idle
  if (state.status === "idle") {
    const pairs = uniquePairs(rows);
    if (pairs.length > 0) {
      setState({ status: "selecting", pairs });
    }
  }

  return useMemo(() => ({ state, selectPair }), [state, selectPair]);
}
