import { ConfiguratorScreen } from "./ConfiguratorScreen.js";
import { LiveConfiguratorScreen } from "./LiveConfiguratorScreen.js";
import { lookupForPool } from "../position/catalogue-lookup.js";
import { usePoolSource } from "./usePoolSource.js";
import { useSnapshotLookup } from "../position/useSnapshotLookup.js";

/**
 * The route shell for `#/size?pool=...`.
 *
 * ## Why this has three branches now
 *
 * The screen serves two sources and a pool may be in either. A pool the committed catalogue holds
 * is sized from its snapshot — the path that has a registry entry, a hash and a receipt. A pool the
 * catalogue does not hold is sized from a live CoinGecko reading: same form, same bounds, same
 * observations, plus a live estimate with no snapshot, no hash and no receipt. A bare `#/size`
 * (the nav's own href) still opens the newest committed snapshot, because there is no pool to read
 * live.
 *
 * ## Why the split is not ceremony
 *
 * `useSnapshotLookup` is a hook, so a page that rendered its own states could only be tested by
 * stubbing `fetch` and waiting for a second render pass, and the state that needs pinning — "a
 * ready load renders a form" — would be the hardest one to reach. The screens are pure functions
 * of what their hooks returned; this file owns the two decisions that need hooks.
 *
 * ## Why the live read is not attempted when the catalogue has the pool
 *
 * Reading a pool live costs a metered CoinGecko call and answers a different question: the
 * committed file is the evidence a run is recorded against, and the form's provenance block names
 * its hash. Substituting a live reading for a pool the catalogue holds would remove the receipt
 * from a screen that can issue one.
 */
export function ConfiguratorPage({ pool }: { readonly pool: string | null }) {
  if (pool === null) return <CommittedConfigurator pool={null} />;

  return <PoolConfigurator pool={pool} />;
}

/** A named pool: a committed snapshot if the catalogue holds one, otherwise a live reading. */
function PoolConfigurator({ pool }: { readonly pool: string }) {
  const source = usePoolSource(pool);

  if (source === "loading") return <ConfiguratorScreen load={{ status: "loading" }} />;
  if (source === "live") return <LiveConfiguratorScreen pool={pool} />;

  return <CommittedConfigurator pool={pool} />;
}

/**
 * The committed path, unchanged.
 *
 * `useSnapshotLookup` throws when the catalogue lacks a named pool, which is why the caller only
 * reaches here once `usePoolSource` has established that the index names it.
 */
function CommittedConfigurator({ pool }: { readonly pool: string | null }) {
  const load = useSnapshotLookup(lookupForPool(pool));

  return <ConfiguratorScreen load={load} />;
}
