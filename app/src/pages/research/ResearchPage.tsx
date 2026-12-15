/**
 * Research: the workspace from which the four modules are opened.
 *
 * ## Why the page has a pool picker at all
 *
 * Two of the four modules are addressed by a pool (`#/research-passport/{pool}`,
 * `#/research-historical/{pool}`). The page will not guess one: the reader picks it, and
 * each pool-addressed card then links to that pool. The other two modules need no pool and
 * stay openable before a choice is made.
 *
 * ## Why the availability label is per module and not one page-wide chip
 *
 * The four modules can do different things with the same data. The Passport is complete for
 * a committed pool and explicitly limited for a live-only one; the Historical screen can
 * only show the window the bridge returned; Cross-Venue can compare only metrics whose
 * identity and units line up; Strategy Autopsy is qualitative unless it is opened from a
 * real Planner result. One chip would be wrong for at least three of them.
 */
import { useEffect, useState } from "react";

import { needsPool, resolveModules } from "./research-links.js";
import { ScreenHead } from "../../components/ScreenHead.js";
import { STATE_LABEL } from "./research-modules.js";
import { PoolChoice } from "./PoolChoice.js";
import { useLinkablePools } from "./useLinkablePools.js";
import { useDiscover } from "../discover/useDiscover.js";
import type { ResearchState } from "./research-modules.js";
import type { ResolvedModule } from "./research-links.js";

export function ResearchPage() {
  const linkablePools = useLinkablePools();
  const { status: catalogueStatus, rows } = useDiscover();
  const [selectedPool, setSelectedPool] = useState<string | null>(null);

  const modules = resolveModules(linkablePools, selectedPool);

  // Auto-select the first pool once the catalogue is readable, so the two pool-addressed
  // cards are openable without a second click. The reader can still change it; the choice
  // is visible in the picker, not implied.
  useEffect(() => {
    if (catalogueStatus === "ready" && rows.length > 0 && selectedPool === null) {
      setSelectedPool(rows[0]!.entry.pool);
    }
  }, [catalogueStatus, rows, selectedPool]);

  return (
    <section className="section-page">
      <ScreenHead
        trail={[]}
        title="Pool Investigation Workspace"
        lede="Investigate the evidence, observations, and limitations of individual liquidity pools. Each module states what it can and cannot tell you about the data that is actually recorded."
      />

      <PoolChoice
        status={catalogueStatus}
        rows={rows}
        selectedPool={selectedPool}
        onSelect={setSelectedPool}
      />

      <section className="research-modules">
        <h2>Research modules</h2>

        <ul className="research-list">
          {modules.map((module) => (
            <li key={module.id}>
              <ModuleCard module={module} selectedPool={selectedPool} />
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}

/** One module card: what it asks, what it can do, and where it opens. */
function ModuleCard({
  module,
  selectedPool,
}: {
  readonly module: ResolvedModule;
  readonly selectedPool: string | null;
}) {
  return (
    <article className={`research-card research-card--${module.state}`}>
      <header className="research-card__head">
        <h2 className="research-card__title">{module.name}</h2>
        <p className={toneClass(module.state)}>{STATE_LABEL[module.state]}</p>
      </header>
      <p className="research-card__question">{module.question}</p>
      <p className="research-card__availability">{module.availability}</p>
      <p className="research-card__today">{module.today}</p>

      <ModuleLink module={module} selectedPool={selectedPool} />
    </article>
  );
}

/**
 * The card's link, or the sentence saying why there is none.
 *
 * A card with no link and a reason is honest; a card with a link that goes nowhere is the
 * defect Phase 9.1.1 found, where every module bounced the reader back to Research.
 */
function ModuleLink({
  module,
  selectedPool,
}: {
  readonly module: ResolvedModule;
  readonly selectedPool: string | null;
}) {
  if (module.href !== null && module.linkLabel !== null) {
    return (
      <p className="research-card__link">
        <a href={module.href}>{module.linkLabel}</a>
      </p>
    );
  }

  if (!needsPool(module)) return null;

  return (
    <p className="research-card__link ui-hint">
      {selectedPool === null
        ? "Choose a pool above to open this module."
        : "This pool is not in the committed catalogue, so this module cannot open it."}
    </p>
  );
}

/**
 * The two module states as chip tones.
 *
 * ## Why only one of them is green
 *
 * `.ui-status--present` is the product's "something exists" tone, and it was used for both
 * states on the reasoning that both cards are openable. That reasoning holds for the *link* and
 * not for the chip: "Available" says this module answers its question from committed data today,
 * while "Research only" says it cannot compute a number without a Planner result handed to it.
 * Painting both green made the limitation wear the same mark as the capability — the exact
 * universal-success use the palette forbids — and a reader scanning four cards saw four green
 * dots and concluded all four could do the same thing.
 *
 * So research-only takes the neutral chip: `--text-muted` on a `--border-strong` outline, with
 * the faint dot the base `.ui-status` already draws. The words still carry the distinction for
 * anyone who cannot see colour, and the card's dashed left edge repeats it structurally.
 */
const TONE: Readonly<Record<ResearchState, string>> = {
  live: "ui-status--present",
  "research-only": "",
};

/** The chip's class list, without a trailing space when the state has no tone of its own. */
function toneClass(state: ResearchState): string {
  const tone = TONE[state];
  return tone === "" ? "ui-status" : `ui-status ${tone}`;
}
