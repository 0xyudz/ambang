import { ConfiguratorForm } from "./ConfiguratorForm.js";
import { Loading } from "../../components/Loading.js";
import { ScreenHead } from "../../components/ScreenHead.js";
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
      <section className="configurator ui-page">
        <ConfiguratorLoadingHead />
        <Loading>Loading the snapshot…</Loading>
      </section>
    );
  }

  if (load.status === "error") {
    return (
      <section className="configurator ui-page">
        <ConfiguratorLoadingHead />
        <p className="ui-empty ui-empty--error" role="alert">
          Could not load the snapshot: {load.message}
        </p>
        <p className="ui-hint">
          <a href="#/discover">Find a pool</a> on Discover with a committed snapshot.
        </p>
      </section>
    );
  }

  return (
    <ConfiguratorForm
      key={formKey(load.ref.pool, load.snapshot)}
      snapshot={load.snapshot}
      date={load.ref.date}
    />
  );
}

/**
 * The head the two non-ready states share.
 *
 * ## Why the states carry a head at all
 *
 * `ConfiguratorForm`'s own head names the pool, the venue and the snapshot day — facts that do
 * not exist until a snapshot has loaded. The two states before it have none of those, so they
 * need the one thing that is true in both: what this screen does. Without it the loading state
 * was a bare `<h1>` and a sentence, which read as an error page rather than as the second step
 * of the nav mid-load.
 *
 * ## Why it is a component and not two copies
 *
 * The two branches are a load in progress and a load that failed, and they are the same screen
 * in the same place. Written twice, the title and the lede would be kept in step by hand — and
 * the lede is the only sentence on either state that says what the reader is waiting for.
 *
 * ## Why it is the shared `ScreenHead`
 *
 * The loading state is a page like any other, and it used to be the one screen in the product
 * whose head carried no crumb — so a reader who arrived from the nav mid-load saw a title with
 * no statement of where they were. The trail names the two areas this screen sits between.
 *
 * ## Why the lede is a parameter
 *
 * A live read has no committed snapshot, and the default sentence says there is one. The live
 * screen passes its own, so the sentence above a spinner names the source the spinner is actually
 * waiting on.
 */
export function ConfiguratorLoadingHead({
  lede = COMMITTED_LEDE,
}: {
  readonly lede?: string;
} = {}) {
  return (
    <ScreenHead
      trail={[{ label: "Planner", href: "#/planner" }]}
      title="Size the position"
      lede={lede}
    />
  );
}

const COMMITTED_LEDE =
  "Price bounds and the share of the recorded window inside them, from a committed snapshot.";

/** The same sentence for a live read, which has no snapshot to name. */
export const LIVE_LEDE =
  "Price bounds and the share of the window inside them, read live from CoinGecko. There is no " +
  "committed snapshot for this pool, so a receipted run cannot be recorded — a live estimate " +
  "can be run below.";
