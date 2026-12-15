/**
 * What every market-bridge operation needs, defined once.
 *
 * ## Why this module exists
 *
 * `bridge.ts` grew the two original operations plus the failure table, the cache
 * policy and the in-flight coalescing. Adding the discovery feeds and the history
 * read there would have pushed one file past the repository's size limit, and the
 * split that a size limit forces is usually the wrong one — so this is the split
 * the *code* wants: the things every operation shares are named here, and each
 * operation file holds only its own validation and its own upstream call.
 *
 * ## Why `BridgeShared` instead of importing `bridge.ts`
 *
 * A second operation module that imported `bridge.ts` for `clientDeps` and
 * `upstreamFailure` would create an import cycle the moment `bridge.ts` wanted to
 * mention the operation. Passing the shared behaviour as a value instead means
 * there is exactly one failure table and one definition of "the same read in
 * flight", and no cycle to reason about.
 *
 * ## Why the key never appears here
 *
 * `BridgeDeps.createClient` is a factory supplied by `api/`, the only layer that
 * may read `process.env`. Nothing in this module can read the key even if it
 * wanted to, which is why the type carries a factory and not a string.
 */
import type { ApiClient } from "../../adapters/coingecko/client.js";
import type { MarketCache } from "../../adapters/coingecko/market-cache.js";
import type { MarketNetwork } from "../../core/types/market-data.js";
import type { InFlight } from "./in-flight.js";
import type { MarketResponse } from "./respond.js";

/**
 * What a route needs, supplied by the caller.
 *
 * `cache` is optional: a serverless instance may be reused, in which case a
 * repeated detail request is served from memory and labelled `cached-live`. When
 * it is absent every request is a fresh read, which is the safe default.
 */
export type BridgeDeps = {
  readonly createClient: () => ApiClient;
  readonly now: () => string;
  readonly cache?: MarketCache;
  /** Freshness window, in milliseconds. Defaults to the core default. */
  readonly freshForMs?: number;
  /**
   * Coalesces identical reads that are already in flight.
   *
   * Optional, and absent means "every caller reads for itself". The production
   * factory supplies it; a test that wants to assert two calls were made can
   * leave it out. See `in-flight.ts` for the amplification this prevents.
   */
  readonly inFlight?: InFlight;
};

/** The parsed request, already reduced to primitives by the runtime adapter. */
export type BridgeRequest = {
  readonly method: string | undefined;
  readonly query: Readonly<Record<string, string | null>>;
};

/** The deps one upstream read needs, built per network. */
export type ClientDeps = {
  readonly client: ApiClient;
  readonly now: () => string;
  readonly network: MarketNetwork;
  readonly freshForMs?: number;
};

/**
 * The behaviour every operation shares, as a value.
 *
 * `bridge.ts` builds this once per request and hands it to the operation it
 * serves. Every member is a function the operation calls, never a field it reads,
 * so a test can substitute one without constructing a whole bridge.
 */
export type BridgeShared = {
  /** Builds the per-network deps: one client, the injected clock, the freshness window. */
  readonly clientDeps: (network: MarketNetwork) => ClientDeps;
  /** Runs `work`, or joins an identical read already in flight. */
  readonly join: <T>(key: string, work: () => Promise<T>) => Promise<T>;
  /** Maps a thrown upstream error to a status and a safe sentence. */
  readonly upstreamFailure: (error: unknown) => MarketResponse;
};
