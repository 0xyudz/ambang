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
import { ScreenHead } from "../../components/ScreenHead.js";
import { CopyableAddress } from "./CopyableAddress.js";
import { plannerHref } from "./card-links.js";
import { intelligenceHref } from "../intelligence/intelligence-links.js";
import { LivePoolPage } from "./LivePoolPage.js";
import { PoolBody } from "./PoolBody.js";
import { exactRow, poolPageSource } from "./pool-source.js";
import type { PoolPageSource } from "./pool-source.js";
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

  return <CataloguePoolPage pool={pool} discover={discover} row={row} source={source} />;
}

/** The committed page, kept separate so its history read starts only for a real row. */
function CataloguePoolPage({
  pool,
  discover,
  row,
  source,
}: {
  readonly pool: string;
  readonly discover: DiscoverState;
  readonly row: DiscoverRow | null;
  readonly source: PoolPageSource;
}) {
  const history = usePoolHistory(pool);
  const [mode, setMode] = useState<ViewMode>("basic");

  return (
    <section className="pool-detail">
      <PoolHeader
        pool={pool}
        name={row?.entry.name ?? null}
        source={source}
        mode={mode}
        onChange={setMode}
      />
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
 *
 * ## Why the title is not "Pool not in the catalogue" until the catalogue has loaded
 *
 * `name` is `null` in three different situations, and they are not the same claim:
 *
 *   - the catalogue is still loading, so nothing is known about this address yet;
 *   - the catalogue failed to load, so nothing *can* be known;
 *   - the catalogue loaded and does not name this pool, which is a fact about the pool.
 *
 * The title used to fall back to "Pool not in the catalogue" for all three, so a reader on a
 * slow connection was told their pool was absent for as long as the read took — and on a
 * failed read they were told it permanently. That is the one claim this page may not make
 * before it has looked. `source` is the same value `PoolDetailPage` already uses to choose
 * between the committed and live bodies, so the head and the body cannot disagree about
 * which state they are in.
 *
 * The address is always printed, so the head still says *which* pool is being read in every
 * state; only the assertion about the catalogue waits for the catalogue.
 */
export function PoolHeader({
  pool,
  name,
  source,
  mode,
  onChange,
}: {
  readonly pool: string;
  readonly name: string | null;
  /** What the page knows about the catalogue, so the title can wait for it. */
  readonly source: PoolPageSource;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  return (
    <>
      <PoolHead pool={pool} name={name} source={source} />
      <div className="pool-detail__view">
        <ViewToggle mode={mode} onChange={onChange} label="How much detail to show" />
        <p className="ui-hint">{VIEW_HINT}</p>
      </div>
    </>
  );
}

/**
 * The page's head.
 *
 * ## Why the crumb is built rather than written
 *
 * It used to read `Discover / pool` — a literal, lowercase placeholder where every other
 * screen in the product prints the name of the thing the reader is looking at, and a `/`
 * where `ScreenHead` draws `›`. The last crumb element is the page's own title, so writing it
 * separately invited the two to disagree: this header's title can be "Reading the catalogue"
 * while its crumb said "pool".
 */
function PoolHead({
  pool,
  name,
  source,
}: {
  readonly pool: string;
  readonly name: string | null;
  /** What the page knows about the catalogue, so the title can wait for it. */
  readonly source: PoolPageSource;
}) {
  return (
    <ScreenHead
      trail={[{ label: "Discover", href: "#/discover" }]}
      title={titleFor(name, source)}
      subject={<CopyableAddress value={pool} what="pool address" />}
      lede={POOL_LEDE}
      controls={
        <p className="pool-detail__actions">
          <a className="ui-button ui-button--secondary" href={plannerHref(pool)}>
            Size a position
          </a>
          <a className="ui-button ui-button--quiet" href={intelligenceHref(pool)}>
            Research this pool
          </a>
        </p>
      }
    />
  );
}

/**
 * The page's one-sentence purpose.
 *
 * It states what the reader can do here rather than what the page contains, because the
 * figures below already say what it contains.
 */
const POOL_LEDE =
  "Everything recorded about this pool, what Ambang can do with it, and the ways in — the " +
  "verdict first, and the evidence behind it one click away.";

/**
 * The head's title, which may not claim absence before the catalogue has answered.
 *
 * Split out so the three-way rule is one readable expression rather than a nested ternary
 * inside JSX, and so a test can name each case. "Pool not in the catalogue" is a fact, and
 * a fact needs a completed lookup behind it; the two pending states say what is actually
 * true of the page instead.
 */
export function titleFor(name: string | null, source: PoolPageSource): string {
  if (name !== null) return name;
  if (source === "pending") return "Reading the catalogue";
  return "Pool not in the catalogue";
}
