/**
 * What the Strategy Autopsy page is about, resolved from the link and the catalogue.
 *
 * ## Why this is a hook and not five lines in the page
 *
 * Resolving a subject takes four sources that have to agree: the link, the catalogue, the
 * reader's selection, and — only when the first two produce nothing — a live read. Written in
 * the page, each of those was a separate expression whose relationship to the others was
 * implied by their order, and the page's own component ended up over the architecture's
 * function-size budget for reasons that had nothing to do with rendering.
 *
 * Here the resolution is one value. The page renders it, and the bodies read it, and neither
 * can see a half-resolved state.
 *
 * ## Why the live read is conditional and the hook is not
 *
 * `useLiveOnlyPool` takes `null` for "do not read" rather than being skipped, because hooks
 * cannot be conditional. Passing `null` in every case where a committed record exists is what
 * keeps this from spending a metered call on a pool whose record the page is already using —
 * the pool the catalogue holds is answered by the catalogue.
 *
 * ## Why a malformed link resolves to no pool
 *
 * The link may still contain a `pool` key, but the rest of it was refused. Selecting that pool
 * would analyse it while silently discarding the assumptions the link tried to hand over, and
 * the reader would have no way to see that had happened. So the subject is empty and the page
 * shows the refusal.
 */
import { useMemo, useState } from "react";

import { useDiscover } from "../discover/useDiscover.js";
import { analyzeStrategy } from "./useStrategyAutopsy.js";
import { parseAutopsyTarget, poolOf } from "./autopsy-link.js";
import { useLiveOnlyPool } from "./useLiveOnlyPool.js";
import type { AutopsyRequest, AutopsyTarget } from "./autopsy-link.js";
import type { StrategyAutopsyData } from "./useStrategyAutopsy.js";
import type { LiveOnlyState } from "./useLiveOnlyPool.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

/** Everything the page needs to decide what to render. */
export type AutopsySubject = {
  readonly target: AutopsyTarget | null;
  readonly row: DiscoverRow | null;
  readonly analysis: StrategyAutopsyData | null;
  /** The address to read live, or `null` when the catalogue answered. */
  readonly livePool: string | null;
  readonly live: LiveOnlyState;
  readonly rows: readonly DiscoverRow[];
  readonly showPicker: boolean;
  readonly select: (pool: string) => void;
};

export function useAutopsySubject(query: string): AutopsySubject {
  const { rows } = useDiscover();
  const target = useMemo(() => parseAutopsyTarget(query), [query]);
  const [selectedPool, setSelectedPool] = useState<string | null>(null);

  const request = target?.kind === "result" ? target.request : null;
  const activePool = poolOf(target) ?? selectedPool;
  const row = findRow(rows, activePool);
  const livePool = row === null ? activePool : null;
  const live = useLiveOnlyPool(livePool);
  const analysis = useMemo(() => analyzeStrategy(row, requestForRow(request, row)), [row, request]);

  return {
    target,
    row,
    analysis,
    livePool,
    live,
    rows,
    // Not under a malformed link: a chooser there would let the reader believe the link had
    // been understood and merely needed a pool.
    showPicker: activePool === null && target?.kind !== "malformed",
    select: setSelectedPool,
  };
}

/** The catalogue row for an address, or `null` when the catalogue does not hold it. */
function findRow(rows: readonly DiscoverRow[], pool: string | null): DiscoverRow | null {
  if (pool === null) return null;
  return rows.find((candidate) => candidate.entry.pool === pool) ?? null;
}

/**
 * The request to analyse for this row.
 *
 * A result link is only a handoff for the pool it names; a link for another pool must not lend
 * its assumptions to this one. `analyzeStrategy` checks this too, and returning `null` here
 * keeps the two consistent.
 */
function requestForRow(
  request: AutopsyRequest | null,
  row: DiscoverRow | null,
): AutopsyRequest | null {
  if (request === null || row === null) return null;
  return request.pool === row.entry.pool ? request : null;
}
