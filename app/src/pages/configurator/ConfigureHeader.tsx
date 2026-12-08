/**
 * The head of the configure step: which pool, which venue, which snapshot, and the way back.
 *
 * ## Why the wire venue id is printed rather than a friendly label
 *
 * `data/index.json`, the pool's own page and the registry all name the venue
 * `raydium-clmm`, so a reader who compares this screen against a committed file needs the
 * string they will find there. A prettified "Raydium CLMM" would be nicer to read and
 * impossible to match against the file the run is recorded from. The mechanism *is*
 * worded, because `clmm` is not the phrase a reader uses for it.
 *
 * ## Why the way back to the pool is in the head
 *
 * Discover hands this screen a pool, and a reader may want that pool's own page before
 * committing to a range. A crumb in the head means the answer is one click away from
 * anywhere on the form, rather than after a scroll past four inputs.
 *
 * ## Why the date is the loader's, not `fetchedAt.slice(0, 10)`
 *
 * The loader resolves the day in UTC. `fetchedAt` is stored with a `Z` today, but an
 * offset such as `+07:00` would make the two disagree and the run link would then name a
 * day whose file does not exist. The date passed in is the one the link carries.
 */
import { ViewToggle } from "../../components/ViewToggle.js";
import { mechanismWord, poolHref } from "../discover/card-links.js";
import type { ViewMode } from "../../components/ViewToggle.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** What the two views differ in, for this screen. */
export const CONFIGURE_VIEW_HINT =
  "Basic shows the bounds, the window and where each number came from. Advanced adds the " +
  "full sentence behind each source.";

export function ConfigureHeader({
  snapshot,
  pool,
  date,
  mode,
  onChange,
}: {
  readonly snapshot: Snapshot;
  readonly pool: string;
  readonly date: string;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  const { dex, name, type } = snapshot.pool;

  return (
    <header className="configurator__header ui-page-head">
      <p className="configurator__crumb">
        <a href="#/discover">Discover</a> / <a href={poolHref(pool)}>pool</a> / Planner
      </p>
      <h1 className="ui-page-head__title">Size the position</h1>
      <p className="configurator__identity">
        <span className="configurator__pool">{name}</span>
        <span className="mono">{dex ?? "unknown venue"}</span>
        <span>{mechanismWord(type)}</span>
        <span className="num">snapshot {date}</span>
      </p>
      <div className="configurator__view">
        <ViewToggle mode={mode} onChange={onChange} label="How much detail to show" />
        <p className="ui-hint">{CONFIGURE_VIEW_HINT}</p>
      </div>
    </header>
  );
}
