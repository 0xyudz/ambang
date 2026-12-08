/**
 * What the page shows once the catalogue has loaded: a pool it names, or a pool it does
 * not.
 *
 * ## Why this is separate from the page
 *
 * The header is the same in every state and the body is where the branches are: a
 * loading catalogue, a catalogue that failed, a pool the catalogue does not name, and a
 * pool it does. Keeping them together is what makes it visible that "not in the
 * catalogue" is only claimed once the catalogue has actually loaded - the same page
 * cannot say "no such pool" and "still reading".
 *
 * ## Why the coverage panels sit above the day list
 *
 * The capability says what Ambang *may* do; the two scans say what has actually been
 * measured about this pool. Those belong together, and both belong above a list of dates.
 * A reader who came to find out whether the exit is concentrated should not have to
 * scroll past a snapshot inventory to reach the answer.
 */
import { Loading } from "../../components/Loading.js";
import { PoolCoverage } from "./PoolCoverage.js";
import { PoolDays } from "./PoolDays.js";
import { PoolRecord } from "./PoolRecord.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { useDiscover } from "./useDiscover.js";
import type { usePoolHistory } from "./usePoolHistory.js";

export function PoolBody({
  discover,
  row,
  pool,
  history,
  detail,
}: {
  readonly discover: ReturnType<typeof useDiscover>;
  readonly row: DiscoverRow | null;
  readonly pool: string;
  readonly history: ReturnType<typeof usePoolHistory>;
  readonly detail: PanelDetail;
}) {
  if (discover.status === "loading") {
    return <Loading>Reading the catalogue and its evidence…</Loading>;
  }
  if (discover.status === "error") {
    return (
      <p className="ui-empty ui-empty--error" role="alert">
        Could not load the catalogue: {discover.error}
      </p>
    );
  }
  if (row === null) return <NotCatalogued pool={pool} />;

  return (
    <>
      <PoolRecord row={row} showRule={detail === "evidence"} />
      <PoolCoverage pool={pool} detail={detail} />
      <PoolDays history={history} />
    </>
  );
}

/**
 * A pool the committed index does not name.
 *
 * A stale link to a pool whose snapshot was removed should say so, not redirect. Landing
 * on Discover would leave the reader unsure whether they mistyped the address or the
 * pool is genuinely absent, and only one of those is worth acting on.
 */
function NotCatalogued({ pool }: { readonly pool: string }) {
  return (
    <div className="ui-empty">
      <p>
        No snapshot in <code>data/index.json</code> names the pool{" "}
        <span className="mono">{pool}</span>.
      </p>
      <p>
        This link may be stale, or the pool may never have been recorded. This page reads
        only the committed catalogue. To read a pool&apos;s live market data, search for its
        address on Discover.
      </p>
      <p>
        <a href="#/discover">Back to Discover</a>
      </p>
    </div>
  );
}
