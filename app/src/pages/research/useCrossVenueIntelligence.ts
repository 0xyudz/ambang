/**
 * Cross-Venue Intelligence's data: the pairs on offer, and the comparison once chosen.
 *
 * ## What changed, and why
 *
 * This module used to be catalogue-only. A pair list built from `data/index.json` and a
 * comparison built from `DiscoverRow`s meant a pool the reader had just discovered live could
 * not be one of the sides — the pool page's own door said so. That made catalogue membership a
 * gate on a research surface, which is exactly what this mission is removing.
 *
 * A live pool now arrives as `?pool=…`, is read once, and joins the comparison as a side whose
 * `source` is `live`. Its pair is added to the picker, so a reader who arrives with a live pool
 * can start from it rather than hunting for a ticker the catalogue happens to record.
 *
 * ## Why the live pool is read here and not in the comparison
 *
 * `comparePair` takes already-read records for its live candidates, so a comparison never spends
 * a metered call on a pool it might not use. The read happens once, when the address arrives, and
 * the resulting record is handed over. This also means the picker can show the live pool's pair
 * before the reader chooses anything.
 *
 * ## What this module still refuses to do
 *
 * - It does not convert an absent value to zero.
 * - It does not infer a fee from a DEX name or a ticker.
 * - It does not compare figures in different units or over different windows.
 * - It does not show a figure for a metric it has marked not comparable.
 * - It does not treat a matching ticker as proof of matching token identity.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { useDiscover } from "../discover/useDiscover.js";
import { loadTokenLogos } from "../../state/token-logo-store.js";
import { comparePair } from "./cross-venue-comparison-result.js";
import { pairOfRecord, pairReason } from "./cross-venue-live-side.js";
import { uniquePairs } from "./cross-venue-pairs.js";
import { useLiveOnlyPool } from "./useLiveOnlyPool.js";
import type { PoolMints } from "./cross-venue-comparison.js";
import type { PairOption, TokenPair } from "./cross-venue-pairs.js";
import type { CrossVenueComparison } from "./cross-venue-comparison-result.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export type { ComparableMetric, Comparability } from "./cross-venue-comparability.js";
export type { MetricKey } from "./cross-venue-metric-keys.js";
export type { PairOption, TokenPair } from "./cross-venue-pairs.js";
export type { CrossVenueComparison, MetricRow, PoolSide } from "./cross-venue-comparison-result.js";
export { METRIC_KEYS } from "./cross-venue-metric-keys.js";

export type CrossVenueState =
  | { readonly status: "idle" }
  | { readonly status: "selecting"; readonly pairs: readonly PairOption[] }
  | { readonly status: "loading"; readonly pair: TokenPair }
  | { readonly status: "ready"; readonly comparison: CrossVenueComparison }
  | { readonly status: "error"; readonly error: string };

/** The live pool this page was opened for, if any, and why it could not be used. */
export type LiveCandidate = {
  readonly pool: string;
  readonly record: MarketPoolRecord | null;
  /** Why there is no usable record. `null` when there is one. */
  readonly problem: string | null;
};

export type CrossVenueData = {
  readonly state: CrossVenueState;
  readonly selectPair: (pair: TokenPair) => void;
  /** The pool named by `?pool=`, resolved. `null` when the link named none. */
  readonly candidate: LiveCandidate | null;
};

/** The recorded mints, read once. A failure leaves the map empty, so nothing is assumed. */
function useRecordedMints(): PoolMints {
  const [mints, setMints] = useState<PoolMints>(new Map());

  useEffect(() => {
    let cancelled = false;

    void loadTokenLogos()
      .then((record) => {
        if (!cancelled) setMints(new Map(record.pairs));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  return mints;
}

/**
 * The pool the link named, read live.
 *
 * A failed read is reported as a `problem` rather than as an empty candidate: "the market service
 * could not be reached" and "the link named no pool" are different facts, and the page must be
 * able to say which one it is looking at.
 */
function useCandidate(pool: string | null): LiveCandidate | null {
  const live = useLiveOnlyPool(pool);

  return useMemo(() => {
    if (pool === null) return null;
    if (live.status === "failed") return { pool, record: null, problem: live.error };
    if (live.status === "ready") return { pool, record: live.record, problem: null };
    return { pool, record: null, problem: null };
  }, [pool, live]);
}

export function useCrossVenueIntelligence(pool: string | null): CrossVenueData {
  const { rows } = useDiscover();
  const [state, setState] = useState<CrossVenueState>({ status: "idle" });
  const mints = useRecordedMints();
  const candidate = useCandidate(pool);

  const livePools = useMemo(
    () => (candidate === null || candidate.record === null ? [] : [candidate.record]),
    [candidate],
  );

  const selectPair = useCallback(
    async (pair: TokenPair) => {
      setState({ status: "loading", pair });

      const outcome = await comparePair(rows, pair, mints, livePools);
      setState(
        outcome.ok
          ? { status: "ready", comparison: outcome.comparison }
          : { status: "error", error: outcome.error },
      );
    },
    [rows, mints, livePools],
  );

  const pairs = useMemo(
    () => withLivePair(uniquePairs(rows), candidate?.record ?? null),
    [rows, candidate],
  );

  return useMemo(
    () => ({
      state: state.status === "idle" && pairs.length > 0 ? { status: "selecting", pairs } : state,
      selectPair,
      candidate,
    }),
    [state, pairs, selectPair, candidate],
  );
}

/**
 * The pair list, with the live pool's own pair added when the catalogue does not record it.
 *
 * The live pool's pair is counted as one pool, which is what it is. It is appended rather than
 * merged into an existing count because the count is "pools recorded in the catalogue" and a live
 * pool is not one — but the pair is offered, because otherwise a reader arriving with a live pool
 * could not start a comparison from it.
 */
export function withLivePair(
  pairs: readonly PairOption[],
  record: MarketPoolRecord | null,
): readonly PairOption[] {
  if (record === null) return pairs;

  const pair = pairOfRecord(record);
  if (pair === null) return pairs;

  const key = `${pair.base}/${pair.quote}`;
  const reversed = `${pair.quote}/${pair.base}`;
  if (pairs.some((option) => `${option.base}/${option.quote}` === key || `${option.base}/${option.quote}` === reversed)) {
    return pairs;
  }

  return [...pairs, { ...pair, count: 1 }];
}

/** Why a live candidate cannot join a comparison, or `null` when it can. */
export function candidateProblem(candidate: LiveCandidate | null): string | null {
  if (candidate === null) return null;
  if (candidate.problem !== null) return candidate.problem;
  if (candidate.record === null) return null;
  if (pairOfRecord(candidate.record) !== null) return null;
  return pairReason(candidate.record);
}
