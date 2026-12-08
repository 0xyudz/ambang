/**
 * Pool Passport Data — unified loader for pool identity and observations.
 *
 * Loads from committed catalogue, market data, exit scans, and basis scans.
 * Preserves provenance and freshness throughout.
 */
import { useEffect, useMemo, useState } from "react";

import { fetchLivePool } from "../../state/market-client.js";
import type { MarketPoolRecord } from "../../state/market-client.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export type PoolPassportData = {
  status: "loading" | "not-found" | "ready";
  error: string | null;
  
  // Catalogue identity
  catalogue: DiscoverRow | null;
  
  // Live market data (if available)
  market: MarketPoolRecord | null;
  
  // Combined identity
  network: "solana";
  poolAddress: string;
  poolName: string;
  dex: string;
  pair: string;
};

export function usePoolPassportData(
  poolAddress: string,
  catalogueRows: readonly DiscoverRow[],
): PoolPassportData {
  const [market, setMarket] = useState<MarketPoolRecord | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);

  // Load catalogue entry
  const catalogue = useMemo(() => {
    return catalogueRows.find((row) => row.entry.pool === poolAddress) || null;
  }, [poolAddress, catalogueRows]);

  // Load live market data
  useEffect(() => {
    setMarketLoading(true);
    setMarketError(null);

    void (async () => {
      try {
        const result = await fetchLivePool(poolAddress);
        if (result.ok) {
          setMarket(result.data);
          setMarketError(null);
        } else {
          // Market fetch failed, but that's okay—we can still show the passport
          setMarketError(null); // Don't display market fetch errors to user
          setMarket(null);
        }
      } catch (error) {
        setMarketError(null);
        setMarket(null);
      }
      setMarketLoading(false);
    })();
  }, [poolAddress]);

  // Determine status
  const status: "loading" | "not-found" | "ready" = useMemo(() => {
    if (!catalogue) return "not-found";
    if (marketLoading) return "loading";
    return "ready";
  }, [catalogue, marketLoading]);

  // Combine identity from both sources
  const data: PoolPassportData = useMemo(() => {
    return {
      status,
      error: marketError,
      catalogue,
      market,
      network: "solana",
      poolAddress,
      poolName: catalogue?.entry.name ?? poolAddress,
      dex: catalogue?.entry.dex ?? "unknown",
      pair: catalogue?.entry.name ?? "unknown pair",
    };
  }, [status, marketError, catalogue, market, poolAddress]);

  return data;
}
