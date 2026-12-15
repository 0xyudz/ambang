/**
 * A pool's liquidity events, with the coverage limit stated as a finding.
 *
 * ## Why the coverage check comes before the call
 *
 * The provider documents this series for **Solana only**, and within Solana only
 * **PumpSwap** and **Meteora DAMM v2**. Measured live: an Orca pool returns
 * `400 {"status":{"error_code":400,"error_message":"Liquidity events are not tracked for
 * this network or DEX."}}`.
 *
 * That `400` is not a failure of the request — the request was perfectly well formed. It is
 * a fact about the provider's coverage, and it would be wrong in two directions to treat it
 * as an error:
 *
 *   - Reporting it as a failed read tells a reader to retry something that will never work.
 *   - Reporting it as an empty list tells a reader the pool's liquidity never changed.
 *
 * So the coverage predicate runs first. When the DEX is outside the documented set, this
 * module returns a `not-covered` finding *without spending a metered call*, and a surface
 * prints "the provider does not track liquidity events for this DEX" rather than either of
 * the two wrong claims above.
 *
 * ## Why the DEX has to be supplied by the caller
 *
 * This module cannot read it: the pool's DEX comes from the detail read, which is a
 * different request. Passing it in makes the dependency visible and lets the caller decide
 * what to do when the DEX is unknown — `null` is treated as not covered, because guessing
 * that an unlabelled pool is a PumpSwap pool would spend a call to learn nothing.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import {
  fetchLiquidityEvents,
  isLiquidityEventCovered,
} from "../adapters/coingecko/endpoints/liquidity-events.js";
import { mapLiquidityEvents } from "../adapters/coingecko/mappers/liquidity-event.js";
import type { LiquidityEvent, Observed } from "../core/types/market-data.js";

/** How many pages one read will walk. Each page is one metered call. */
export const LIQUIDITY_EVENT_PAGES = 3;

/**
 * What a liquidity read found, in the three shapes a surface must render differently.
 *
 * `not-covered` is the one that is neither success nor failure, and it is the reason this
 * type exists rather than a `readonly LiquidityEvent[]`:
 *
 *   - `ok` — events were read. `dropped` says how many rows were unreadable.
 *   - `none` — the pool is covered and the window held no events. A real answer.
 *   - `not-covered` — the provider does not track this DEX. No call was made.
 *
 * These three are the only ones a payload may carry, because each is a *fact about the
 * pool*. A failed read is not a fact about the pool, so it is not in this union — see
 * `LiquidityEventsOutcome`.
 */
export type LiquidityEventsFinding =
  | {
      readonly status: "ok";
      readonly events: Observed<readonly LiquidityEvent[]>;
      readonly dropped: number;
      readonly pages: number;
      /** `exhausted` is the only reason that justifies "this is every event". */
      readonly stopReason: string;
    }
  | { readonly status: "none"; readonly reason: string }
  | { readonly status: "not-covered"; readonly reason: string };

/**
 * What the read produced: a renderable finding, or the error that stopped it.
 *
 * ## Why the failure carries the error object and not a sentence
 *
 * The bridge has to turn a failure into an HTTP status, and the difference between a plan
 * limit and a bad key lives in the provider's `error_code`, which is a field on the thrown
 * error and not part of its message. Reducing it to a string here and letting the bridge
 * parse the string back is the prose-matching that `upstream-failure.ts` exists to avoid.
 *
 * So `failed` carries the original `error` and is deliberately **not** a payload: it is an
 * in-process value the bridge maps, and a surface never sees it. `reason` is there for a
 * log line and for an in-process caller that has no HTTP context.
 *
 * ## Why this is not a throw
 *
 * Liquidity events are supplementary: the pool's price, depth and volume come from the
 * detail read, and this series only explains how the depth got there. A caller reading
 * `readLiquidityEvents` directly should not have to wrap it in a `try` to keep showing the
 * pool. The bridge still reports the failure to the browser as an HTTP status, because
 * that route's only answer *is* the liquidity series — the two callers want different
 * things from the same failure, so the function reports it and each caller decides.
 */
export type LiquidityEventsOutcome =
  | LiquidityEventsFinding
  | { readonly status: "failed"; readonly reason: string; readonly error: unknown };

export type LiquidityEventsDeps = {
  readonly client: ApiClient;
  readonly network: string;
  readonly poolAddress: string;
  /** The pool's DEX as the detail read reported it, or `null` when it was absent. */
  readonly dexId: string | null;
  readonly maxPages?: number;
};

/**
 * Reads a pool's liquidity events, or explains why it will not.
 *
 * Returns the outcome rather than throwing: liquidity events are supplementary to the
 * pool's price and depth, and losing them must not fail a caller that is showing those.
 * The bridge, whose entire answer *is* the series, turns a `failed` outcome into an HTTP
 * status; a surface composing a pool page renders the other three and shows the failure as
 * a panel-level note. That is the same rule the trade tape follows, for the same reason.
 */
export async function readLiquidityEvents(
  deps: LiquidityEventsDeps,
): Promise<LiquidityEventsOutcome> {
  if (!isLiquidityEventCovered(deps.network, deps.dexId)) {
    return {
      status: "not-covered",
      reason: notCoveredReason(deps.network, deps.dexId),
    };
  }

  try {
    const result = await fetchLiquidityEvents(deps.client, {
      network: deps.network,
      pool: deps.poolAddress,
      maxPages: deps.maxPages ?? LIQUIDITY_EVENT_PAGES,
    });
    const mapped = mapLiquidityEvents(result.events);

    // A covered pool with an empty page is a real answer and not a failure. It is kept
    // distinct from `ok` so a surface can say "no liquidity events in this window" instead
    // of rendering an empty timeline that looks like a broken read.
    if (!mapped.events.present) {
      return { status: "none", reason: mapped.events.reason };
    }

    return {
      status: "ok",
      events: mapped.events,
      dropped: mapped.dropped,
      pages: result.pages,
      stopReason: result.stopReason,
    };
  } catch (error) {
    return {
      status: "failed",
      reason: error instanceof Error ? error.message : String(error),
      error,
    };
  }
}

/**
 * The sentence for a DEX the provider does not track.
 *
 * It names the two covered DEXes on purpose: a reader told only "not covered" cannot tell
 * whether to look elsewhere, while a reader told which venues *are* covered knows whether
 * this pool could ever appear. The list is quoted from the reference page, not inferred.
 */
function notCoveredReason(network: string, dexId: string | null): string {
  if (network !== "solana") {
    return "CoinGecko tracks liquidity events only on Solana, so none are available for this network.";
  }

  // A blank id is treated as unreported rather than interpolated: the type admits `""`,
  // and the measured failure of that branch was the sentence "does not track liquidity
  // events for  pools", which reads as a provider statement about a venue that was never
  // named. The bridge normalizes this to `null`, so this is the in-process caller's guard.
  if (dexId === null || dexId.trim() === "") {
    return (
      "This pool's DEX was not reported, and CoinGecko tracks liquidity events only for " +
      "PumpSwap and Meteora DAMM v2 pools. No read was attempted."
    );
  }

  return (
    `CoinGecko does not track liquidity events for ${dexId} pools. Its coverage is PumpSwap ` +
    "and Meteora DAMM v2 only, so no read was attempted rather than reporting an empty list."
  );
}
