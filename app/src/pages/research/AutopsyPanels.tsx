/**
 * The four panels a Strategy Autopsy page is made of.
 *
 * ## Why the panels are their own module
 *
 * The page owns exactly one decision — which state to render — and the panels own what each
 * depth of the analysis says. Held in one file, the page was over the architecture size
 * limit, and that limit is a proxy for "this file answers more than one question". Split,
 * the page is a shell and each panel can be read, and rendered, on its own.
 *
 * ## The three depths, in order
 *
 *   1. **The mode and its reason** — always visible, never behind a control. P-6: depth may
 *      be hidden, doubt may not.
 *   2. **The assumptions and the range trade-offs** — the body of the analysis.
 *   3. **The limitations** — collapsed into a `<details>`, because they are a reference list
 *      a returning reader does not need to re-read and they are the same five sentences for
 *      every pool.
 *
 * The limitations are collapsed but never hidden: `<details>` is a native disclosure,
 * keyboard-operable with no JavaScript, and its summary states what is inside.
 */
import type {
  SensitivityScenario,
  StrategyAssumptions,
  StrategyAutopsyData,
} from "./useStrategyAutopsy.js";
import type { ModeBanner } from "./autopsy-mode.js";
import { linkNotice, modeBanner } from "./autopsy-mode.js";
import { LiveAssumptionsPanel } from "./LiveAssumptionsPanel.js";

/**
 * A finished analysis, whichever mode it is in: the banner, the assumptions, the width
 * trade-off and the limitations.
 *
 * ## Why the assumptions panel is chosen by mode and not by "are there assumptions"
 *
 * The two panels print different things. A committed analysis has seven values a Planner
 * result named; a live-only analysis has three facts and four stated unknowns. Rendering the
 * committed panel for a live pool would print `Unknown` in four cells with no reasons, and
 * rendering the live panel for a committed pool would drop four values that do exist. So the
 * mode selects the panel, and a fourth mode added to the union is a type error here rather
 * than a silently missing section.
 */
export function StrategyAnalysisView({
  analysis,
  linkPool,
}: {
  readonly analysis: StrategyAutopsyData;
  readonly linkPool: string | null;
}) {
  return (
    <div className="research-strategy-analysis">
      <ModePanel analysis={analysis} banner={modeBanner(analysis)} notice={linkNotice(linkPool, analysis)} />
      {analysis.mode === "result-backed" ? (
        <StrategyAssumptionsPanel assumptions={analysis.assumptions} />
      ) : null}
      {analysis.mode === "live-only" ? (
        <LiveAssumptionsPanel assumptions={analysis.assumptions} />
      ) : null}
      <RangeSensitivityPanel sensitivities={analysis.sensitivities} />
      <StrategyLimitationsPanel />
    </div>
  );
}

/**
 * The mode, its reason, and what happened to the link.
 *
 * The heading *is* the mode, so a reader navigating by headings is told which mode the page
 * is in before reading any figure. The reason is never behind a disclosure.
 */
export function ModePanel({
  analysis,
  banner,
  notice,
}: {
  readonly analysis: StrategyAutopsyData;
  readonly banner: ModeBanner;
  readonly notice: string | null;
}) {
  const heading = HEADINGS[analysis.mode];

  return (
    <section className="research-panel">
      <h2 className="research-panel__title">{heading}</h2>
      <p className={`ui-hint ${TONE_CLASS[banner.tone]}`}>{banner.text}</p>

      {notice !== null ? (
        <p className="ui-hint ui-hint--warning research-notice">{notice}</p>
      ) : null}

      <ResearchOnlyReason analysis={analysis} />
    </section>
  );
}

/**
 * The heading each mode is published under.
 *
 * A lookup rather than a ternary chain, because the heading is the one place a reader
 * navigating by headings learns which mode the page is in: a mode added to the union
 * without a heading here is a type error, whereas a ternary would silently fall through
 * to whichever branch was last.
 */
const HEADINGS: Readonly<Record<StrategyAutopsyData["mode"], string>> = {
  "result-backed": "Result-backed autopsy",
  qualitative: "Qualitative analysis",
  "live-only": "Live market analysis",
};

/** The tone classes a banner can take. `grant` reuses the affirmative hint, not a new colour. */
const TONE_CLASS: Readonly<Record<ModeBanner["tone"], string>> = {
  grant: "",
  muted: "ui-hint--muted",
  warning: "ui-hint--warning",
};

/**
 * Why this pool cannot be simulated, in the reader's own terms.
 *
 * Rendered for the two modes that carry a reason. A result-backed analysis has none to
 * give: its pool was authorised, which is what allowed a result to exist.
 *
 * The two labels differ because the two causes differ. A `qualitative` pool *is* classified
 * and the classification refused it — R41 has no model for its mechanism, or a rule
 * declined. A `live-only` pool has never been classified at all, and the difference matters
 * to a reader deciding whether to wait for verification or to give up on the pool.
 */
function ResearchOnlyReason({ analysis }: { readonly analysis: StrategyAutopsyData }) {
  if (analysis.mode === "result-backed" || analysis.reason === null) return null;

  const label =
    analysis.mode === "live-only"
      ? "Why this pool cannot be simulated:"
      : "Why this pool is research only:";

  return (
    <p className="ui-hint ui-hint--muted research-notice">
      <strong>{label}</strong> {analysis.reason}
    </p>
  );
}

/**
 * The assumptions the Planner result named, in the reader's terms.
 *
 * Only ever rendered for a result-backed analysis, because these values come from the
 * request the Planner actually ran. In qualitative mode there is nothing to show, and
 * printing defaults here would be the same overclaim the mode banner exists to prevent.
 */
export function StrategyAssumptionsPanel({
  assumptions,
}: {
  readonly assumptions: StrategyAssumptions;
}) {
  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Strategy Assumptions</h2>
      <div className="research-assumptions-grid">
        <Assumption label="Pool" value={assumptions.poolName} />
        <Assumption label="Token Pair" value={tokensText(assumptions.tokens)} />
        <Assumption label="Mechanism" value={assumptions.mechanism ?? "Not recorded"} />
        <Assumption label="Position Size" value={assumptions.positionSize} />
        <Assumption label="Range Width" value={assumptions.rangeWidth} />
        <Assumption label="Fee Assumption" value={assumptions.feeAssumption} />
        <Assumption label="Lookback" value={`${String(assumptions.lookbackDays)} days`} />
      </div>
    </section>
  );
}

/** The pair, or the sentence that says the result did not record one. */
function tokensText(tokens: readonly string[]): string {
  return tokens.length > 0 ? tokens.join(" / ") : "Not recorded";
}

function Assumption({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="research-assumption">
      <span className="research-assumption__label">{label}</span>
      <span className="research-assumption__value">{value}</span>
    </div>
  );
}

/**
 * The width trade-off, which is descriptive in both modes.
 *
 * This panel makes no claim about this pool's numbers: it explains how range width trades
 * fee capture against exit risk, and says in the same breath that numerical results come
 * only from a Planner run.
 */
export function RangeSensitivityPanel({
  sensitivities,
}: {
  readonly sensitivities: readonly SensitivityScenario[];
}) {
  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Range Trade-offs</h2>
      <p className="ui-hint">
        LP strategy effectiveness depends heavily on range width. These scenarios explain the
        trade-off; numerical results come only from a Planner run.
      </p>
      <div className="research-sensitivity-grid">
        {sensitivities.map((scenario) => (
          <div key={scenario.widthPct} className="research-scenario">
            <h3 className="research-scenario__name">{scenario.name}</h3>
            <p className="research-scenario__description">{scenario.description}</p>
            <p className="research-scenario__explanation">{scenario.explanation}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The limitations, behind a native disclosure.
 *
 * `<details>`/`<summary>` rather than a button and state, because the browser already gives
 * this keyboard operation, an expanded/collapsed announcement, and no JavaScript. The
 * summary names what is inside, so the reader knows what they would be opening.
 *
 * The fifth sentence is the one that stops the whole page from overclaiming, so it is
 * present in both modes: without a Planner result this module performs no autopsy.
 */
export function StrategyLimitationsPanel() {
  return (
    <details className="ui-explainer research-limitations">
      <summary>Important limitations of this module</summary>
      <ul className="research-limitations-list">
        <li>Strategy Autopsy is analytical research, not investment advice.</li>
        <li>Historical analysis shows past behavior; it does not predict future LP returns.</li>
        <li>
          Market volatility, fee structure, and mechanism design all affect strategy
          performance.
        </li>
        <li>
          Numerical simulation results are produced by the Planner and require a committed pool
          with valid evidence.
        </li>
        <li>
          Without a Planner result this module is qualitative: it explains assumptions and
          trade-offs and performs no autopsy.
        </li>
      </ul>
    </details>
  );
}
