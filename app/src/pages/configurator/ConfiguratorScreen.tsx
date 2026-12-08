import { ConfiguratorForm } from "./ConfiguratorForm.js";
import { formKey } from "./form-key.js";
import type { SnapshotLoad } from "../position/useSnapshotLookup.js";

/**
 * The Size screen's three states, as a pure function of the load.
 *
 * ## Why this is separate from the page
 *
 * The page owns one thing the test cannot: a hook. Splitting the render out means
 * the screen can be rendered from a `ready` load in a test with no network stub and
 * no second render pass — and the claim that needs pinning is exactly this render:
 * that a `ready` load produces a form rather than the "Pick a pool first" empty
 * state that used to be the answer for every arrival from the nav.
 *
 * ## Why a bare `#/size` is no longer an empty state
 *
 * The nav links to `#/size` with nothing after it. This page used to answer "Pick a
 * pool first on the Find Pool screen." — which made the second step of a five-step
 * nav the one step that did nothing, while `#/stability` and `#/rolling` opened real
 * numbers from the same click. The loader now falls back to the newest snapshot, and
 * the form's header prints the pool name, the venue and the snapshot date, so the
 * choice is visible rather than implied. Discover is one click away for a
 * different pool.
 *
 * ## Why the snapshot's own date travels with it
 *
 * `snapshotDate` normalises `fetchedAt` to UTC before taking the day, and the Run
 * button used to re-derive it with `fetchedAt.slice(0, 10)`. Those agree only while
 * `fetchedAt` is stored with a `Z` suffix; an offset such as `+07:00` would make the
 * two disagree and the run link would name a day whose file does not exist. The date
 * the loader resolved is the date the link carries.
 */
export function ConfiguratorScreen({ load }: { readonly load: SnapshotLoad }) {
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
        <p className="state state--error" role="alert">
          Could not load the snapshot: {load.message}
        </p>
        <p className="state">
          <a href="#/discover">Find a pool</a> on Discover with a committed snapshot.
        </p>
      </section>
    );
  }

  return (
    <ConfiguratorForm
      key={formKey(load.ref.pool, load.snapshot)}
      snapshot={load.snapshot}
      pool={load.ref.pool}
      date={load.ref.date}
    />
  );
}
