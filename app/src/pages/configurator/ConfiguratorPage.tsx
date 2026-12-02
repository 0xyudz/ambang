import { ConfiguratorForm } from "./ConfiguratorForm.js";
import { useSnapshotForPool } from "./useSnapshotForPool.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The route shell for `#/size?pool=...`.
 *
 * Its only job is to turn three load states into three screens. The form itself
 * lives in `ConfiguratorForm.tsx`, because a component that both fetches and
 * renders the whole form is a component that cannot be rendered in a test without
 * a network stub.
 */
export function ConfiguratorPage({ pool }: { readonly pool: string | null }) {
  const load = useSnapshotForPool(pool);

  if (pool === null) {
    return (
      <section className="configurator">
        <h1>Size the position</h1>
        <p className="state">
          Pick a pool first on the <a href="#/pools">Find Pool</a> screen.
        </p>
      </section>
    );
  }

  if (load.status === "loading") {
    return (
      <section className="configurator">
        <h1>Size the position</h1>
        <p className="state">Loading the snapshot…</p>
      </section>
    );
  }

  if (load.status === "error") {
    return (
      <section className="configurator">
        <h1>Size the position</h1>
        <p className="state state--error">Could not load the snapshot: {load.message}</p>
      </section>
    );
  }

  return <ConfiguratorForm key={formKey(pool, load.snapshot)} snapshot={load.snapshot} pool={pool} />;
}

/**
 * A remount key, so the form's state cannot survive a change of subject.
 *
 * The form's initial values are derived from the snapshot: the fee is pre-filled
 * from that pool's chain result, and the lookback is capped at that pool's
 * history. React reuses component state when the element type and position match,
 * so navigating from one pool to another kept the previous pool's typed values —
 * measured: PancakeSwap has no fee tier, so its field starts empty, and going from
 * there to Orca (which does have a DEX default) left Orca's field empty too.
 *
 * A key is the smallest honest fix. The alternative, resetting inside the hook on
 * a changed `feeTier` prop, would have to distinguish "the prop changed because
 * the pool changed" from "the prop changed because the user edited the field",
 * and it would still leave the size and width from the old pool in place.
 *
 * Exported so a test can pin the two properties that matter: a different pool
 * gives a different key, and so does a different snapshot of the same pool.
 */
export function formKey(pool: string, snapshot: Snapshot): string {
  return `${pool}/${snapshot.fetchedAt}`;
}
