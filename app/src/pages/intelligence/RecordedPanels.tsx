/**
 * The four panels that read committed files, each beside its own explanations.
 *
 * ## Why the panels are handed in rather than built here
 *
 * `exitPanel`, `basisPanel` and `tradingHoursPanel` are the same functions the result card and the
 * pool page call. Building them in this component meant one read per panel, which was right while
 * this was the only view. The Basic view now draws a dashboard of the same evidence, so both views
 * are built from one read in `useRecordedReadings` and handed down. That is what makes the card and
 * the table the same object: the dashboard cannot disagree with the evidence because it is
 * rendering the same panels.
 *
 * ## Why each panel is still its own component
 *
 * Each is a `<PanelBlock>` with its own guide, and the guide is what a panel owes the reader: what
 * is measured, what it means, what it does not prove and what limits apply. One component per
 * panel keeps that pairing explicit and keeps a panel from rendering without its explanation.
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
import { ExitPanelView } from "../exit/ExitPanelView.js";
import { TradingHoursPanelView } from "../hours/TradingHoursPanel.js";
import { CoveragePanelView } from "./CoveragePanelView.js";
import { PanelGuideList } from "./PanelGuideList.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { RecordedPanelId } from "./panel-guide.js";
import type { RecordedReadings } from "./useRecordedReadings.js";
import type { ViewMode } from "../../components/ViewToggle.js";

/** The inputs every recorded panel shares. */
export type RecordedInput = {
  readonly readings: RecordedReadings;
  readonly detail: PanelDetail;
  readonly mode: ViewMode;
};

/** One recorded panel, chosen by id, so a group can mount only the panels it names. */
export function RecordedPanel({ id, input }: { readonly id: RecordedPanelId; readonly input: RecordedInput }) {
  if (id === "exit") {
    return (
      <PanelBlock id="exit" mode={input.mode}>
        <ExitPanelView panel={input.readings.exit} detail={input.detail} />
      </PanelBlock>
    );
  }

  if (id === "basis") {
    return (
      <PanelBlock id="basis" mode={input.mode}>
        <BasisPanelView panel={input.readings.basis} detail={input.detail} />
      </PanelBlock>
    );
  }

  if (id === "hours") {
    return (
      <PanelBlock id="hours" mode={input.mode}>
        <TradingHoursPanelView panel={input.readings.hours} />
      </PanelBlock>
    );
  }

  return (
    <PanelBlock id="coverage" mode={input.mode}>
      <CoveragePanelView panel={input.readings.coverage} detail={input.detail} />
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
 *
 * ## Why the block carries the panel's id as a DOM id
 *
 * The dashboard's "open the evidence" affordance moves focus to the panel it summarised, and it
 * finds it by this id. That is why the id is on the block rather than derived from the panel's own
 * heading: the four panels word their headings themselves, and a lookup that depended on that
 * wording would break the first time a sentence was edited.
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
    <div className={`panel-block panel-block--${id}`} id={`panel-${id}`} tabIndex={-1}>
      {children}
      <PanelGuideList id={id} mode={mode} />
    </div>
  );
}
