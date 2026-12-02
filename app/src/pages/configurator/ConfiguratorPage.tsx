import { ConfiguratorForm } from "./ConfiguratorForm.js";
import { formKey } from "./form-key.js";
import { useSnapshotForPool } from "./useSnapshotForPool.js";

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
