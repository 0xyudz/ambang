/**
 * Resolving a research module's target against the committed catalogue.
 *
 * ## Why the resolution is here and not in the table
 *
 * `research-modules.ts` is a static table: it describes four modules, not six pools. The
 * panel targets need a pool, and which pool has an exit scan is a fact about
 * `data/index.json` and `data/exit/index.json` - files the table must not read, because
 * it is imported by a test that asserts the module list and nothing else.
 *
 * ## Why this takes three fields and not a `DiscoverRow`
 *
 * A link needs a pool address, a date to compare, and two coverage flags. Accepting a
 * whole `DiscoverRow` would mean the caller has to load six snapshots - several hundred
 * kilobytes - to render four links, and would invite this module to read fields it has no
 * business reading. `LinkablePool` is the smallest shape that answers the question, and a
 * `DiscoverRow` satisfies it structurally.
 *
 * ## Why the newest pool and not the first
 *
 * Several pools can have a scan. Picking the first in index order would be arbitrary and
 * would change if the index were re-sorted; the newest snapshot is the same rule every
 * other screen uses when a link names no date, so the choice is predictable.
 *
 * ## Why a missing pool yields no link rather than a fallback
 *
 * If no pool has the recording, the module's link has nothing to open. Falling back to
 * Discover would be exactly the vague link this change removes, so the module renders
 * without one - and the `today` sentence, which never claimed a pool was chosen, is
 * still true.
 */
import { poolHref } from "../discover/card-links.js";
import { RESEARCH_MODULES } from "./research-modules.js";
import type { ResearchModule, ResearchTarget } from "./research-modules.js";

/** The catalogue facts a link resolution reads. A `DiscoverRow` satisfies this. */
export type LinkablePool = {
  readonly entry: { readonly pool: string; readonly date: string };
  readonly coverage: { readonly basis: boolean; readonly exit: boolean };
};

/** A module with its link resolved, or `null` when there is nothing to open. */
export type ResolvedModule = ResearchModule & { readonly href: string | null };

export function resolveModules(pools: readonly LinkablePool[]): readonly ResolvedModule[] {
  return RESEARCH_MODULES.map((module) => ({ ...module, href: hrefOf(module.target, pools) }));
}

function hrefOf(target: ResearchTarget | null, pools: readonly LinkablePool[]): string | null {
  if (target === null) return null;
  if (target.kind === "route") return target.href;

  const pool = newestWith(pools, target.coverage);
  return pool === null ? null : poolHref(pool);
}

/**
 * The newest pool whose index records a given scan, or `null`.
 *
 * `date` is `YYYY-MM-DD`, so string comparison is date comparison and no clock is
 * involved. Ties are impossible: the index holds one file per pool per day.
 */
function newestWith(pools: readonly LinkablePool[], coverage: "exit" | "basis"): string | null {
  const candidates = pools.filter((pool) => pool.coverage[coverage]);
  if (candidates.length === 0) return null;

  const newest = candidates.reduce((best, pool) => (pool.entry.date > best.entry.date ? pool : best));
  return newest.entry.pool;
}
