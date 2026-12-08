/**
 * One pool's own page: what was recorded, what Ambang can do with it, and the ways in.
 *
 * ## Why this page exists
 *
 * Discover answers "which pools are there". A reader who has picked one needs a place
 * that gathers everything recorded about it — every committed day, which of the
 * optional recordings exist, and the classification — without scrolling a list. It is
 * also the stable target for a link: a card's name, a bookmark, and a chat message all
 * land on the same address.
 *
 * ## Why the capability comes first
 *
 * The recorded facts describe the pool. The capability describes what Ambang can do,
 * and those are different claims. A reader who reads the history depth first will treat
 * "Research only" as a footnote, so it is stated above the figures with its reason.
 *
 * ## Why this page has a Basic / Advanced view
 *
 * The page carries two kinds of thing: a verdict a reader can act on, and the evidence
 * behind it. Both matter and they are not equally readable, so the control at the top
 * switches between them rather than deleting either. Basic is the default because it is
 * the one that can be read without having read the methodology; Advanced adds the two
 * evidence tables, the rule id and the snapshot list. Nothing honesty-critical is
 * Advanced-only: the capability, its reason, every verdict line and every disclosure
 * render in both views.
 *
 * ## Why the view is state on the page and not in the URL
 *
 * A view preference is not a fact about the pool, and a `?view=` parameter would make two
 * links to the same pool render differently for a reader who did not write it. A
 * module-level store would leak one page's choice onto the next. Local state resets on
 * navigation, which is the behaviour a reader expects of a disclosure control.
 */
import { useState } from "react";

import { ViewToggle, VIEW_HINT } from "../../components/ViewToggle.js";
import { plannerHref } from "./card-links.js";
import { intelligenceHref } from "../intelligence/intelligence-links.js";
import { LivePoolPage } from "./LivePoolPage.js";
import { PoolBody } from "./PoolBody.js";
import { exactRow, poolPageSource } from "./pool-source.js";
import { useDiscover } from "./useDiscover.js";
import { usePoolHistory } from "./usePoolHistory.js";
import type { ViewMode } from "../../components/ViewToggle.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { DiscoverState } from "./useDiscover.js";

/**
 * The route for `#/pool/<address>`, in two branches.
 *
 * A pool the committed catalogue names keeps the recorded-snapshot page it has always
 * had. A pool it does not name — including one found by live search — gets a live
 * market-data page read by address. The branch waits for the catalogue: while it is
 * loading or failed, neither answer is known, so the page shows that state instead of
 * guessing.
 *
 * The live branch has its own head and no Planner / Intelligence doors, because those
 * screens read a snapshot this pool does not have. Keeping the two pages separate is
 * what stops a live record from borrowing the authority of a committed one.
 */
export function PoolDetailPage({ pool }: { readonly pool: string }) {
  const discover = useDiscover();
  const row = exactRow(discover.rows, pool);
  const source = poolPageSource(discover.status, row !== null);

  if (source === "live") return <LivePoolPage pool={pool} />;

  return <CataloguePoolPage pool={pool} discover={discover} row={row} />;
}

/** The committed page, kept separate so its history read starts only for a real row. */
function CataloguePoolPage({
  pool,
  discover,
  row,
}: {
  readonly pool: string;
  readonly discover: DiscoverState;
  readonly row: DiscoverRow | null;
}) {
  const history = usePoolHistory(pool);
  const [mode, setMode] = useState<ViewMode>("basic");

  return (
    <section className="pool-detail">
      <PoolHeader pool={pool} name={row?.entry.name ?? null} mode={mode} onChange={setMode} />
      <PoolBody
        discover={discover}
        row={row}
        pool={pool}
        history={history}
        detail={mode === "advanced" ? "evidence" : "verdict"}
      />
    </section>
  );
}

/**
 * The page head: the way back, the pool's name, its address, the way into the Planner and
 * the view control.
 *
 * The control is rendered in every state, including the one where the catalogue has not
 * loaded. A control that appears only once the content arrives would jump into place
 * under the reader's cursor.
 *
 * ## Why "Size a position" is offered on every pool, including a refused one
 *
 * Sizing runs no engine — the configurator only computes the price bounds and the share of
 * the window inside them. So it is a door for every pool, exactly as it is on the Planner
 * landing page. The label says what the screen does (size, not simulate), and the
 * capability card below states whether a run would be authorized; a reader who opens the
 * form therefore meets the refusal before filling it in, not after.
 *
 * Exporting this component gives the tests a pure subject: the page itself reads two
 * stores, so a static render of it could only prove that loading looks like loading.
 */
export function PoolHeader({
  pool,
  name,
  mode,
  onChange,
}: {
  readonly pool: string;
  readonly name: string | null;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  return (
    <header className="ui-page-head pool-detail__header">
      <p className="pool-detail__crumb">
        <a href="#/discover">Discover</a> / pool
      </p>
      <h1 className="ui-page-head__title">{name ?? "Pool not in the catalogue"}</h1>
      <p className="pool-detail__address mono">{pool}</p>
      <p className="pool-detail__actions">
        <a className="ui-button ui-button--secondary" href={plannerHref(pool)}>
          Size a position
        </a>
        <a className="ui-button ui-button--quiet" href={intelligenceHref(pool)}>
          Research this pool
        </a>
      </p>
      <div className="pool-detail__view">
        <ViewToggle mode={mode} onChange={onChange} label="How much detail to show" />
        <p className="ui-hint">{VIEW_HINT}</p>
      </div>
    </header>
  );
}
