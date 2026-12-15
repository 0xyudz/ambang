/**
 * What the Intelligence route shows, as one value derived from the two loads.
 *
 * ## Why the page's branches are a module
 *
 * `IntelligencePage` owns two hooks, so the choice between "committed", "live", "failed" and
 * "nothing to show" can only be observed by mounting React and stubbing a network. That is
 * exactly the layer where a state gets forgotten: the failed live read rendered an empty page
 * with a `Back to Discover` link and nothing else — no heading, no subject, no reason, no
 * alert — because the final `return` in the component was a catch-all that no test could reach.
 * Pulling the decision out makes every branch a value a test can name.
 *
 * ## Why a named pool with no live state yet is `loading`
 *
 * `useLiveIntelligence` starts at `unavailable` and only becomes `loading` in an effect. If the
 * page rendered that first value directly, a reader arriving on a named pool would see "the
 * catalogue holds nothing" for one frame before the read began — a claim about the catalogue
 * that is false and that the reader cannot tell from a real one. So `unavailable` with a named
 * pool is the read that is about to start, and only a null pool is genuinely "nothing to show".
 *
 * ## Why the loading sentences name the pool
 *
 * G-8: every loading message names its subject. "Reading this pool's live market data" does not
 * say which pool, and on a route whose whole purpose is to talk about one address that is the
 * one word the sentence needs.
 */
import { liveFailure } from "./live-intelligence-lines.js";
import type { LiveIntelligenceState } from "../../state/market-intelligence.js";
import type { IntelligenceState } from "./useIntelligence.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export type IntelligenceScreen =
  /** A load is in flight. `message` names what is being read and for which pool. */
  | { readonly kind: "loading"; readonly message: string }
  /**
   * The committed catalogue could not be read. This is a failed load, so it may alert.
   *
   * `pool` is the address the link named, or `null` for the bare route. It travels with the
   * failure because "Could not read this pool" without saying *which* pool is a sentence a reader
   * cannot act on: the page used to render that headline over the loader's message and nothing
   * else, so an address typo, a deleted snapshot and a broken index all produced the same page.
   */
  | { readonly kind: "error"; readonly message: string; readonly pool: string | null }
  /** Committed files were read; the committed body renders them. */
  | { readonly kind: "committed"; readonly state: Ready }
  /** One live response arrived; the live body renders it. */
  | { readonly kind: "live"; readonly record: MarketPoolRecord }
  /** The live read failed. The page must say which pool and why. */
  | {
      readonly kind: "live-failed";
      readonly pool: string;
      readonly headline: string;
      readonly message: string;
    }
  /** No pool was named and the catalogue is empty: there is no subject to be about. */
  | { readonly kind: "no-pool" };

/** The `ready` branch of `useIntelligence`, named so a screen cannot carry another. */
export type Ready = Extract<IntelligenceState, { status: "ready" }>;

export function intelligenceScreen(input: {
  readonly committed: IntelligenceState;
  readonly live: LiveIntelligenceState;
  readonly pool: string | null;
}): IntelligenceScreen {
  if (input.committed.status === "loading") {
    return { kind: "loading", message: "Reading this pool's recorded files…" };
  }
  if (input.committed.status === "error") {
    return { kind: "error", message: input.committed.message, pool: input.pool };
  }
  if (input.committed.status === "ready") return { kind: "committed", state: input.committed };

  return liveScreen(input.live, input.pool);
}

function liveScreen(live: LiveIntelligenceState, pool: string | null): IntelligenceScreen {
  if (pool === null) return { kind: "no-pool" };
  if (live.status === "ready") return { kind: "live", record: live.record };
  if (live.status === "error") {
    const failure = liveFailure(live.kind, live.message);
    return { kind: "live-failed", pool, headline: failure.headline, message: failure.message };
  }

  return { kind: "loading", message: `Reading live market data for ${pool}…` };
}
