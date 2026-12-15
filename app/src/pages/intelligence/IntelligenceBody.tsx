/**
 * The Intelligence page once the pool's files are read.
 *
 * ## Why the loaded state is its own component
 *
 * The page owns three things a test cannot reach — a hook, a parsed link and a view toggle — and
 * the render that matters is this one: the head, the three facts, the dashboard or the groups, and
 * the two analysis doors, all built from a `ready` load. Splitting it out means that render is a
 * pure function of values, so it can be asserted without a network stub and without a second render
 * pass.
 *
 * ## Why there is no list of the four sub-screens here
 *
 * There used to be, under the heading "Four measurements of this pool". It repeated the four
 * subjects the bands above already carry — the concentration ring, the fee-quality absence, this
 * pool's own hours and the record card — so a reader who had just read the page met the same four
 * names again, as four links, with nothing new in them. The doors moved onto the cards whose
 * subject each screen continues: the sub-screens are still one click away, and the page says one
 * thing once. The two analysis doors below stay, because they are a different question — how much
 * of a result was the window — and have no card above them.
 *
 * ## Why this component owns the recorded readings
 *
 * Both views are built from one read of the committed files: the Basic dashboard summarises the
 * four panels, and the Advanced view renders them in full. Reading them here — rather than in each
 * view — is what makes the card and the table the same object, so the dashboard cannot show a
 * figure the evidence does not.
 *
 * ## Why the view toggle is in this component's props and not its state
 *
 * The control has to render in every state the body can be in, including the one where a panel is
 * still reading its own file. Holding the mode in the page and passing it down means the toggle
 * cannot be unmounted by a panel's load state, which would move it under the reader's cursor.
 *
 * ## Why the two analysis doors are last
 *
 * They re-run one position many times over, which is a question a reader asks after reading what
 * the panels found. Putting them above the evidence would invite the click before the reading.
 */
import { VIEW_HINT, ViewToggle } from "../../components/ViewToggle.js";
import { IntelligenceDashboard } from "./dashboard/IntelligenceDashboard.js";
import { IntelligenceHead } from "./IntelligenceHead.js";
import { IntelligenceWarnings } from "./IntelligenceWarnings.js";
import { PanelGroups } from "./PanelGroups.js";
import { StepList } from "../context/StepList.js";
import { intelligenceSteps } from "./intelligence-steps.js";
import { parseAnalysisPosition } from "./page-data.js";
import { subjectLines } from "./subject-lines.js";
import { useEvidenceOpener } from "./useEvidenceOpener.js";
import { useRecordedReadings } from "./useRecordedReadings.js";
import type { EvidenceTarget } from "./useEvidenceOpener.js";
import type { IntelligenceQuery } from "./intelligence-query.js";
import type { AnalysisPosition } from "./intelligence-steps.js";
import type { RecordedReadings } from "./useRecordedReadings.js";
import type { SimulationRequest } from "../result/result-params.js";
import type { Capability } from "../../state/capability.js";
import type { IntelligenceState } from "./useIntelligence.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import type { ViewMode } from "../../components/ViewToggle.js";

/** The `ready` branch of `useIntelligence`, named so this component cannot be handed another. */
type Ready = Extract<IntelligenceState, { status: "ready" }>;

export function IntelligenceBody({
  state,
  parsed,
  query,
  mode,
  onChange,
}: {
  readonly state: Ready;
  readonly parsed: IntelligenceQuery;
  /** The route's own query string, so the dashboard's section index stays on this pool. */
  readonly query: string;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  const { entry, snapshot, capability, recordings, warnings } = state;
  // The three subject rows and the position the doors carry are both derived from the same four
  // values, so they are built together rather than recomputed at each call site.
  const { lines, position } = bodyData(state, parsed.request);
  const readings = useRecordedReadings({ pool: entry.pool, date: entry.date, snapshot, recordings });
  const openEvidence = useEvidenceOpener(onChange);
  const head = { pool: entry.pool, name: entry.name, date: entry.date, capability, lines };

  return (
    <section className="section-page intelligence-page">
      <IntelligenceHead {...head} />
      <IntelligenceWarnings lines={warnings} problem={parsed.problem} />
      <ViewControl mode={mode} onChange={onChange} />
      <BodyView
        mode={mode}
        readings={readings}
        snapshot={snapshot}
        capability={capability}
        date={entry.date}
        query={query}
        position={position}
        onOpenEvidence={openEvidence}
      />
      <AnalysisDoors position={position} capability={capability} />
    </section>
  );
}

/**
 * The one place the two views differ.
 *
 * Basic is the dashboard; Advanced is the evidence. They are separate components rather than one
 * component with a `detail` flag, because they are different readings of the same panels — a card
 * summarises, a panel tabulates — and a single component would have to be both.
 */
function BodyView({
  mode,
  readings,
  snapshot,
  capability,
  date,
  query,
  position,
  onOpenEvidence,
}: {
  readonly mode: ViewMode;
  readonly readings: RecordedReadings;
  readonly snapshot: Snapshot;
  readonly capability: Capability;
  readonly date: string;
  /** The route's own query string, so the dashboard's section index stays on this pool. */
  readonly query: string;
  /** The band the reader arrived with; the dashboard's four sub-screen doors carry it. */
  readonly position: AnalysisPosition | null;
  readonly onOpenEvidence: (id: EvidenceTarget) => void;
}) {
  if (mode === "advanced") {
    return <PanelGroups readings={readings} capability={capability} detail="evidence" mode={mode} />;
  }

  return (
    <IntelligenceDashboard
      readings={readings}
      snapshot={snapshot}
      capability={capability}
      date={date}
      query={query}
      position={position}
      onOpenEvidence={onOpenEvidence}
    />
  );
}

/**
 * The three subject rows and the position the two doors carry, built together.
 *
 * `position` is `null` when the venue has no known fee tier and no position can be built; the
 * doors then link bare, and their destinations resolve their own default. That is a real answer,
 * not a failure to derive one.
 */
function bodyData(state: Ready, request: SimulationRequest | null) {
  const { entry, snapshot, capability, recordings, newestDate } = state;

  return {
    lines: subjectLines({
      capability,
      recordings,
      date: entry.date,
      historyDays: snapshot.series.day.length,
      newestDate,
    }),
    position: parseAnalysisPosition(entry, snapshot, request),
  };
}

/** The Basic / Advanced control, with the sentence that says what the switch changes. */
function ViewControl({
  mode,
  onChange,
}: {
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  return (
    <div className="intelligence-page__view">
      <ViewToggle mode={mode} onChange={onChange} label="How much detail to show" />
      <p className="ui-hint">{VIEW_HINT}</p>
    </div>
  );
}

/**
 * The two analysis screens, and the reason they may be withheld.
 *
 * Both re-run one position many times over, which is a question a reader asks after reading what
 * the panels found. Putting them above the evidence would invite the click before the reading,
 * and `StepList` withholds each door with the classifier's own sentence when the pool has no
 * authorization — so the reader is never offered a click whose destination would refuse it.
 */
function AnalysisDoors({
  position,
  capability,
}: {
  readonly position: AnalysisPosition | null;
  readonly capability: Capability;
}) {
  return (
    <section className="intelligence-next" aria-labelledby="intelligence-next-heading">
      <h2 className="intelligence-next__title" id="intelligence-next-heading">
        How much of a result was the window?
      </h2>
      <p className="intelligence-next__lede">
        Two screens re-run one position many times over: from every starting point, and across
        every period length. Both need an authorized run, so both are withheld for a pool Ambang
        cannot simulate — with the reason stated rather than discovered after the click.
      </p>
      <StepList steps={intelligenceSteps(position)} capability={capability} />
    </section>
  );
}
