/**
 * The four panels that read committed files, each beside its own five explanations.
 *
 * ## Why the panels are built by their existing builders
 *
 * `exitPanel`, `basisPanel` and `tradingHoursPanel` are the same functions the result card and
 * the pool page call, fed by the same hooks. Reusing them is what keeps this screen from
 * becoming a second interpretation of the same evidence: the sentence a reader reads here is
 * the sentence the result card would print, because it is the same sentence.
 *
 * ## Why each panel is its own component
 *
 * Two of the four need a hook and two are pure. A single component calling both hooks would
 * work, but it would also mean every group render mounts the exit and basis hooks even when
 * that group holds neither panel — the groups split these four two-and-two. One component per
 * panel means a group mounts exactly the hooks its panels need.
 *
 * ## Why every state prints
 *
 * Each of these panels can be reading, measured, not recorded, or could not be read, and all
 * four are sentences. A panel that rendered nothing while loading would be indistinguishable
 * from one that measured and found nothing, which is the distinction this area exists to
 * make. The guide renders regardless, so what the panel measures is stated even when the
 * panel itself has no figure to show.
 *
 * ## Why the guide sits under the panel rather than above it
 *
 * The panel leads with its finding — a heading, a sentence, and the numbers behind them. The
 * five explanations qualify that finding, so they read after it. Putting them first would make
 * every panel open on four caveats and bury the one number the reader came for.
 */
import { BasisPanelView } from "../basis/BasisPanelView.js";
import { basisPanel } from "../basis/basis-lines.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import { ExitPanelView } from "../exit/ExitPanelView.js";
import { exitPanel } from "../exit/exit-lines.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import { TradingHoursPanelView } from "../hours/TradingHoursPanel.js";
import { tradingHoursPanel } from "../hours/trading-hours-lines.js";
import { CoveragePanelView } from "./CoveragePanelView.js";
import { PanelGuideList } from "./PanelGuideList.js";
import { coveragePanel } from "./coverage-lines.js";
import { tradingHoursProfile } from "../../../../core/engine/hours/trading-hours.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { RecordedPanelId } from "./panel-guide.js";
import type { Recordings } from "./panel-access.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import type { ViewMode } from "../../components/ViewToggle.js";

/** The inputs every recorded panel shares. */
export type RecordedInput = {
  readonly pool: string;
  readonly date: string;
  readonly snapshot: Snapshot;
  readonly recordings: Recordings;
  readonly detail: PanelDetail;
  readonly mode: ViewMode;
};

/** One recorded panel, chosen by id, so a group can mount only the panels it names. */
export function RecordedPanel({ id, input }: { readonly id: RecordedPanelId; readonly input: RecordedInput }) {
  if (id === "exit") return <ExitBlock input={input} />;
  if (id === "basis") return <BasisBlock input={input} />;
  if (id === "hours") return <HoursBlock input={input} />;

  return <CoverageBlock input={input} />;
}

function ExitBlock({ input }: { readonly input: RecordedInput }) {
  const exit = useExitDependency({ pool: input.pool });

  return (
    <PanelBlock id="exit" mode={input.mode}>
      <ExitPanelView panel={exitPanel(exit, input.pool)} detail={input.detail} />
    </PanelBlock>
  );
}

function BasisBlock({ input }: { readonly input: RecordedInput }) {
  const basis = useWrapperBasis({ pool: input.pool });

  return (
    <PanelBlock id="basis" mode={input.mode}>
      <BasisPanelView panel={basisPanel(basis)} detail={input.detail} />
    </PanelBlock>
  );
}

function HoursBlock({ input }: { readonly input: RecordedInput }) {
  const panel = tradingHoursPanel(tradingHoursProfile(input.snapshot.series.hour));

  return (
    <PanelBlock id="hours" mode={input.mode}>
      <TradingHoursPanelView panel={panel} />
    </PanelBlock>
  );
}

function CoverageBlock({ input }: { readonly input: RecordedInput }) {
  const panel = coveragePanel({
    recordings: input.recordings,
    historyDays: input.snapshot.series.day.length,
    date: input.date,
  });

  return (
    <PanelBlock id="coverage" mode={input.mode}>
      <CoveragePanelView panel={panel} detail={input.detail} />
    </PanelBlock>
  );
}

/**
 * One panel and its explanation.
 *
 * ## Why there is no question line here
 *
 * Each of these panels opens on its own `<h2>`, and every one of those headings is already the
 * question the panel answers — `EXIT_HEADING` and `BASIS_HEADING` are questions, `tradingHoursPanel`
 * and `coveragePanel` each build one. A `PanelQuestion` above them printed the same question twice;
 * for the wrapper-basis panel the two strings were byte-identical. The panel's own heading is the
 * label, so the block adds only the guide.
 */
function PanelBlock({
  id,
  mode,
  children,
}: {
  readonly id: RecordedPanelId;
  readonly mode: ViewMode;
  readonly children: React.ReactNode;
}) {
  return (
    <div className={`panel-block panel-block--${id}`}>
      {children}
      <PanelGuideList id={id} mode={mode} />
    </div>
  );
}
