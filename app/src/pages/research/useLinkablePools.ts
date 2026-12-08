/**
 * The smallest catalogue the Research page needs to resolve four links.
 *
 * ## Why not `useDiscover`
 *
 * `useDiscover` loads one snapshot per pool - six files, several hundred kilobytes - to
 * answer questions Discover asks and Research does not. Research needs a pool address, a
 * date and two "was it recorded" flags, and the index plus the two recording catalogues
 * hold exactly that. Reading them here keeps the page's cost proportional to what it
 * shows.
 *
 * ## Why a failure is not fatal
 *
 * The page's own content is a static table of four modules. If the catalogue cannot be
 * read, the modules still render with their questions and their states - the links are
 * the only thing lost, and `resolveModules` already renders a module without a link. A
 * research page that blanked because an optional recording file was malformed would be
 * hiding four honest paragraphs behind a data problem.
 *
 * ## Why this is a separate hook from `useDiscover`
 *
 * Two hooks reading the same stores would be two answers to "what is in the catalogue".
 * These read different stores and answer different questions, so there is no second
 * answer to disagree with - `useDiscover` decides capability, this one decides links.
 */
import { useEffect, useState, useSyncExternalStore } from "react";

import { latestByPool } from "../pool-picker/pool-selection.js";
import { loadBasisIndex } from "../../state/basis-index-store.js";
import { loadExitIndex } from "../../state/exit-index-store.js";
import { getState, loadIndex, subscribe } from "../../state/snapshot-store.js";
import type { LinkablePool } from "./research-links.js";

export function useLinkablePools(): readonly LinkablePool[] {
  const store = useSyncExternalStore(subscribe, getState, getState);
  const [pools, setPools] = useState<readonly LinkablePool[]>([]);

  useEffect(() => {
    void loadIndex().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (store.status !== "ready") return;

    let cancelled = false;
    void catalogue(latestByPool(store.entries)).then((next) => {
      if (!cancelled) setPools(next);
    });
    return () => {
      cancelled = true;
    };
  }, [store.status, store.entries]);

  return pools;
}

/**
 * The index collapsed to one row per pool, with the two recording flags attached.
 *
 * A recording catalogue that cannot be read contributes no flags rather than failing the
 * whole list: an unreadable `data/exit/index.json` means the page cannot offer that link,
 * which is exactly what an empty set means here.
 */
async function catalogue(
  entries: ReturnType<typeof latestByPool>,
): Promise<readonly LinkablePool[]> {
  const [basis, exit] = await Promise.all([poolsOf(loadBasisIndex), poolsOf(loadExitIndex)]);

  return entries.map((entry) => ({
    entry: { pool: entry.pool, date: entry.date },
    coverage: { basis: basis.has(entry.pool), exit: exit.has(entry.pool) },
  }));
}

async function poolsOf(load: () => Promise<readonly { readonly pool: string }[]>): Promise<Set<string>> {
  try {
    return new Set((await load()).map((item) => item.pool));
  } catch {
    return new Set();
  }
}
