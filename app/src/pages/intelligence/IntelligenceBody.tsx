/**
 * The Intelligence page once the pool's files are read.
 *
 * ## Why the loaded state is its own component
 *
 * The page owns three things a test cannot reach — a hook, a parsed link and a view toggle — and
 * the render that matters is this one: the head, the three facts, the groups and the two doors,
 * all built from a `ready` load. Splitting it out means that render is a pure function of values,
 * so it can be asserted without a network stub and without a second render pass.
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
import { IntelligenceHead } from "./IntelligenceHead.js";
import { PanelGroups } from "./PanelGroups.js";
import { StepList } from "../context/StepList.js";
import { intelligenceSteps } from "./intelligence-steps.js";
import { parseAnalysisPosition } from "./page-data.js";
import { subjectLines } from "./subject-lines.js";
import type { IntelligenceQuery } from "./intelligence-query.js";
import type { AnalysisPosition } from "./intelligence-steps.js";
import type { SimulationRequest } from "../result/result-params.js";
import type { Capability } from "../../state/capability.js";
import type { IntelligenceState } from "./useIntelligence.js";
import type { ViewMode } from "../../components/ViewToggle.js";

/** The `ready` branch of `useIntelligence`, named so this component cannot be handed another. */
type Ready = Extract<IntelligenceState, { status: "ready" }>;

export function IntelligenceBody({
  state,
  parsed,
  mode,
  onChange,
}: {
  readonly state: Ready;
  readonly parsed: IntelligenceQuery;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  const { entry, snapshot, capability, recordings, warnings } = state;
  // The three subject rows and the position the doors carry are both derived from the same four
  // values, so they are built together rather than recomputed at each call site.
  const { lines, position } = bodyData(state, parsed.request);

  return (
    <section className="section-page intelligence-page">
      <IntelligenceHead
        pool={entry.pool}
        name={entry.name}
        date={entry.date}
        capability={capability}
        lines={lines}
      />

      <Warnings lines={warnings} problem={parsed.problem} />
      <ViewControl mode={mode} onChange={onChange} />

      <PanelGroups
        pool={entry.pool}
        date={entry.date}
        snapshot={snapshot}
        recordings={recordings}
        capability={capability}
        detail={mode === "advanced" ? "evidence" : "verdict"}
        mode={mode}
      />

      <AnalysisDoors position={position} capability={capability} />
    </section>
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

/**
 * A catalogue read that failed is a sentence, not a silent absence.
 *
 * A malformed `data/exit/index.json` means the page cannot say whether an exit scan exists, which
 * is different from saying it does not. The warning keeps the two apart, and a bad position link
 * is reported beside it rather than instead of it — the pool is known either way.
 */
function Warnings({
  lines,
  problem,
}: {
  readonly lines: readonly string[];
  readonly problem: string | null;
}) {
  if (lines.length === 0 && problem === null) return null;

  return (
    <div className="intelligence-page__warnings" role="alert">
      {problem === null ? null : <p className="ui-empty ui-empty--error">{problem}</p>}
      {lines.map((line) => (
        <p key={line} className="ui-empty ui-empty--error">
          {line}
        </p>
      ))}
    </div>
  );
}
