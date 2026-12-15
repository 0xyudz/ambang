/**
 * Pool Passport Data — unified loader for pool identity and observations.
 *
 * ## Why "not in the catalogue" is not "not found"
 *
 * The committed catalogue is a set of recorded snapshots, not a register of which pools
 * exist. A pool absent from it may be perfectly real — the bridge can fetch its live
 * market data — and calling that "not found" would tell a reader a live pool does not
 * exist. So the states are separated:
 *
 *   - `ready` with a `catalogue` row  — a committed pool, fully described.
 *   - `ready` without one             — a **live-only** pool. Identity comes from the
 *                                       market record; mechanism, program identity and
 *                                       simulation authorization remain unknown, and
 *                                       the view says so rather than guessing.
 *   - `not-found`                     — neither source could describe the address.
 *
 * ## Why the market fetch error is not printed as the pool's fault
 *
 * A failed bridge call (no API layer, network fault) is a fact about this deployment,
 * not about the pool. It is kept separately so the view can distinguish "we could not
 * check" from "we checked and there is nothing".
 */
import { useEffect, useMemo, useState } from "react";

import { fetchLivePool } from "../../state/market-client.js";
import type { MarketPoolRecord } from "../../state/market-client.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export type PoolPassportData = {
  status: "loading" | "not-found" | "ready";
  /** Why live market data could not be read. `null` when it was, or was not needed. */
  error: string | null;

  /** Catalogue identity — present only for a committed pool. */
  catalogue: DiscoverRow | null;
  /** Live market data, when the bridge answered for this pool. */
  market: MarketPoolRecord | null;
  network: "solana";
  poolAddress: string;
  poolName: string;
  dex: string;
  pair: string;
};

/**
 * Everything the loader knows once the market read has settled.
 *
 * ## Why this is one object rather than four parameters
 *
 * The four fields are not independent knobs — they are a single snapshot of one address's
 * load, and every one of them is needed to answer even the first question ("what is this
 * pool called"). Passing them separately let a caller pair a `catalogue` row with a
 * `market` record read for a different address, which is the one mistake this module
 * exists to prevent. As an object there is no way to express that pairing.
 *
 * `status` is deliberately *not* a field: it is derived from the rest by `statusOf`, so
 * there is exactly one place it is decided and no way for a caller to pass a `status` that
 * contradicts the data beside it.
 */
export type LoadedPool = {
  readonly poolAddress: string | null;
  readonly catalogue: DiscoverRow | null;
  readonly market: MarketPoolRecord | null;
  readonly marketError: string | null;
  readonly marketLoading: boolean;
};

/** The market record's name, or `null` when it did not report one. */
function marketNameOf(market: MarketPoolRecord | null): string | null {
  return market?.name.present === true ? market.name.value : null;
}

/** The market record's venue, or `null` when it did not report one. */
function marketDexOf(market: MarketPoolRecord | null): string | null {
  return market?.dex.present === true ? market.dex.value : null;
}

/**
 * The first value that exists, or `fallback` when none does.
 *
 * Exists so each identity field is one flat call instead of a `??` chain. The chains were
 * correct, but four of them in one object literal is where a later edit drops a term.
 *
 * An empty string is *kept*: it is a value the provider actually returned, and silently
 * replacing it with a label would hide that the field came back blank.
 */
function firstPresent(
  fallback: string,
  ...values: readonly (string | null | undefined)[]
): string {
  for (const value of values) {
    if (value !== null && value !== undefined) return value;
  }
  return fallback;
}

/**
 * The pool's three display strings, resolved from the committed catalogue first and the
 * live record second.
 *
 * Catalogue first is not an arbitrary preference: a committed row is the identity the rest
 * of the product was built against, so a live record that spells the venue differently must
 * not make the same pool look like two.
 */
function identityOf(loaded: LoadedPool): Pick<PoolPassportData, "poolName" | "dex" | "pair"> {
  const committed = loaded.catalogue?.entry ?? null;
  const name = marketNameOf(loaded.market);
  const dex = marketDexOf(loaded.market);

  return {
    poolName: firstPresent(loaded.poolAddress ?? "", committed?.name, name),
    dex: firstPresent("Unknown venue", committed?.dex, dex),
    pair: firstPresent("Unidentified pair", committed?.name, name),
  };
}

/**
 * The load state, from the data rather than from a flag someone passed in.
 *
 * The order is load-bearing and each step is a distinct finding:
 *
 *   1. No address is not a failed load — nothing was asked for.
 *   2. Still reading is not "not found"; a slow bridge is not an absent pool.
 *   3. A committed row describes the pool even when the bridge is unreachable.
 *   4. A live record with no committed row is a real pool — live-only.
 *   5. Neither source could describe it: that, and only that, is `not-found`.
 */
export function statusOf(loaded: LoadedPool): PoolPassportData["status"] {
  if (loaded.poolAddress === null) return "not-found";
  if (loaded.marketLoading) return "loading";
  if (loaded.catalogue !== null) return "ready";
  if (loaded.market !== null) return "ready";
  return "not-found";
}

/**
 * Build a passport data object from loaded state.
 *
 * Exported so the three decisions it makes — status, identity precedence, and the fallback
 * labels — can be tested directly. They cannot be reached through the hook in this
 * repository's test environment: there is no DOM, so every component test renders with
 * `renderToStaticMarkup` and effects never run. A rule that only the effect can exercise is
 * a rule nothing checks, which is how the extraction that fixed this file's size errors
 * could have changed the precedence without a single test noticing.
 */
export function buildPassportData(loaded: LoadedPool): PoolPassportData {
  return {
    status: statusOf(loaded),
    error: loaded.marketError,
    catalogue: loaded.catalogue,
    market: loaded.market,
    network: "solana",
    poolAddress: loaded.poolAddress ?? "",
    ...identityOf(loaded),
  };
}

/**
 * Reads the pool's live market record, reporting failure as state rather than throwing.
 *
 * ## Why this is not inside the effect
 *
 * The effect has to do three things — cancel on unmount, report a failure, and clear the
 * loading flag — and interleaving those with the request made one function that no longer
 * fit on a screen. Here the request is one straight line and the cancellation is the
 * caller's single check.
 *
 * ## Why the error is kept rather than swallowed
 *
 * A failed read is a fact about *this deployment* (no API layer, a network fault), not
 * about the pool, so it is returned as a value the view can print as "we could not check"
 * — which is a different sentence from "we checked and there is nothing".
 */
async function readMarket(
  poolAddress: string,
): Promise<{ readonly market: MarketPoolRecord | null; readonly error: string | null }> {
  try {
    const result = await fetchLivePool(poolAddress);
    if (result.ok) return { market: result.data, error: null };
    return { market: null, error: result.error };
  } catch (error) {
    return { market: null, error: error instanceof Error ? error.message : String(error) };
  }
}

/** The committed row for an address, or `null` when the catalogue does not describe it. */
function catalogueRowFor(
  poolAddress: string | null,
  rows: readonly DiscoverRow[],
): DiscoverRow | null {
  if (poolAddress === null) return null;
  return rows.find((row) => row.entry.pool === poolAddress) ?? null;
}

export function usePoolPassportData(
  poolAddress: string | null,
  catalogueRows: readonly DiscoverRow[],
): PoolPassportData {
  const [market, setMarket] = useState<MarketPoolRecord | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);

  const catalogue = useMemo(
    () => catalogueRowFor(poolAddress, catalogueRows),
    [poolAddress, catalogueRows],
  );

  useEffect(() => {
    setMarketLoading(poolAddress !== null);
    setMarketError(null);
    setMarket(null);
    if (poolAddress === null) return;

    let cancelled = false;
    void (async () => {
      const read = await readMarket(poolAddress);
      if (cancelled) return;
      setMarket(read.market);
      setMarketError(read.error);
      setMarketLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [poolAddress]);

  return useMemo(
    () =>
      buildPassportData({
        poolAddress,
        catalogue,
        market,
        marketError,
        marketLoading,
      }),
    [poolAddress, catalogue, market, marketError, marketLoading],
  );
}
