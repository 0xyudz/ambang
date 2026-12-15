/**
 * Intelligence page body for live market data.
 *
 * ## Why this is separate from IntelligenceBody
 *
 * Live pools show only two panels (Trading Hours and Data Coverage) and cannot access analysis
 * doors or exit/basis scans. The page structure is simpler and the data flow is entirely
 * different — no committed snapshots, no position state, only live market readings.
 *
 * ## Why the origin block sits above the panels
 *
 * C-10: every figure states its origin in the four-word vocabulary of
 * `core/market/origin.ts`, and a cached reading may never print "Live". A reader who meets the
 * numbers first will assume they are live, so origin, freshness and completeness are stated
 * before the first panel. The block itself is `LiveSourceNote` — the same component Discover's
 * live card and the live pool page render, so the three screens cannot disagree about what a
 * cached reading is called.
 *
 * ## Why the head uses the shared page-head classes
 *
 * The first version applied `ui-page-title`, `ui-page-head__pool`, `ui-page-nav`,
 * `intelligence-controls`, `intelligence-body`, `intelligence-footnote` and
 * `intelligence-page` — none of which had a CSS rule. The `h1` therefore rendered at the
 * browser's default 32px/700 with default margins, and the address at default paragraph
 * spacing, on the one page whose title is meant to sit in the product's type scale. The head
 * now composes `.ui-page-head` and its existing sub-classes, and `.intelligence-page`,
 * `.intelligence-body` and `.intelligence-footnote` are defined in `intelligence.css`.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { ScreenHead } from "../../components/ScreenHead.js";
import { VIEW_HINT, ViewToggle } from "../../components/ViewToggle.js";
import { LiveIntelligencePanels } from "./LiveIntelligencePanels.js";
import { LiveSourceNote } from "../discover/LiveSourceNote.js";
import { liveCapability } from "../discover/LivePoolCard.js";
import { retrievedDate } from "./live-intelligence-lines.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { Crumb } from "../../components/ScreenHead.js";
import type { ViewMode } from "../../components/ViewToggle.js";

export function LiveIntelligenceBody({
  record,
  pool,
  mode,
  onChange,
}: {
  readonly record: MarketPoolRecord;
  readonly pool: string | null;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  return (
    <section className="section-page intelligence-page">
      <LiveIntelligenceHead record={record} pool={pool} />
      <LiveSourceNote record={record} />
      <div className="intelligence-page__view">
        <ViewToggle mode={mode} onChange={onChange} label="How much detail to show" />
        <p className="ui-hint">{VIEW_HINT}</p>
      </div>
      <div className="intelligence-body">
        <LiveIntelligencePanels
          input={{ record, detail: mode === "advanced" ? "evidence" : "verdict", mode }}
        />
      </div>
      <LiveIntelligenceFootnote />
      <p className="intelligence-head__actions">
        <a className="ui-button ui-button--secondary" href="#/discover">
          Back to Discover
        </a>
      </p>
    </section>
  );
}

/**
 * Which pool, which page, and what Ambang may do with it.
 *
 * The capability is computed by `liveCapability`, the same function the live card and the live
 * detail page use, so a live reading cannot become a granted simulation by being displayed on a
 * bigger page. It is `research-only`: this page renders Trading Hours and Data Coverage from a
 * real market response, so "data unavailable" would be false above its own panels.
 */
function LiveIntelligenceHead({
  record,
  pool,
}: {
  readonly record: MarketPoolRecord;
  readonly pool: string | null;
}) {
  const capability = liveCapability();
  const address = pool ?? record.poolAddress;
  const day = retrievedDate(record);

  return (
    <ScreenHead
      trail={[{ label: "Intelligence", href: "#/intelligence" }, ...poolTrail(address)]}
      title="Intelligence: Live Market Data"
      lede={LIVE_LEDE}
      // The capability and the retrieval date qualify the whole page, so they sit with the
      // subject rather than below the panels: a reader who read the figures first would take
      // a live reading for committed evidence.
      subject={
        <div className="intelligence-head__status">
          <CapabilityStatus state={capability.state} hint={capability.reason} />
          <p className="intelligence-head__date num">
            {day === null ? "Retrieval date unknown" : `Retrieved ${day}`}
          </p>
        </div>
      }
    />
  );
}

/**
 * The live page's one-sentence purpose.
 *
 * It states the boundary rather than the content: one live response is not a committed
 * snapshot, not technical evidence, and cannot authorise a run.
 */
const LIVE_LEDE =
  "This pool is not in the committed catalogue, so this page reads one live CoinGecko " +
  "response. It is not a committed snapshot, it is not technical evidence, and it cannot " +
  "authorise a simulation. For historical analysis, exit routes and a receipt, a pool must " +
  "be recorded in data/.";

/** The pool as an ancestor crumb; the address is the only name a live pool has. */
function poolTrail(pool: string): readonly Crumb[] {
  return [{ label: pool, href: `#/pool/${encodeURIComponent(pool)}` }];
}

/**
 * What this page cannot show for a live pool, and what would make it showable.
 *
 * Each item names the reason rather than only the absence: "Exit routes are not shown" reads as
 * a product decision, while "exit scans read a committed snapshot" tells the reader what would
 * have to exist. The last line names the command that creates it.
 */
function LiveIntelligenceFootnote() {
  return (
    <section className="intelligence-next" aria-labelledby="live-footnote-heading">
      <h2 className="intelligence-next__title" id="live-footnote-heading">
        What is not shown for live pools
      </h2>
      <ul className="intelligence-footnote">
        <li>
          <strong>Exit routes.</strong> An exit scan reads a committed snapshot and is not
          performed on a live reading.
        </li>
        <li>
          <strong>Wrapper basis.</strong> A basis scan reads a committed snapshot and is not
          performed on a live reading.
        </li>
        <li>
          <strong>Analysis doors.</strong> Stability and rolling re-run one position many times
          over a committed window. A live reading has no such window and no authorization, so
          neither screen is offered.
        </li>
      </ul>
      <p className="intelligence-next__lede">
        To add this pool to the recorded catalogue, run <code>npm run record</code>.
      </p>
    </section>
  );
}
