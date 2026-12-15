/**
 * Strategy Autopsy — research workspace for analyzing LP strategy assumptions.
 *
 * ## Three modes, stated on screen
 *
 * When the page is opened from a Planner result link it shows the assumptions that result
 * named and labels the analysis "result-backed". When it is opened bare it shows a
 * qualitative explanation and says, in the reader's terms, that no Planner result was handed
 * over — so it has not performed an autopsy. And when the address names a pool the catalogue
 * does not hold, it reads that pool live and labels the analysis "live market analysis":
 * three facts from the market record, four stated unknowns, and no claim to a result.
 *
 * The third mode is what stops catalogue membership from gating this module. A pool read live
 * is a real pool, and refusing to describe it because no file records it would make the
 * research surfaces reachable only for addresses Ambang had already committed.
 *
 * The module never runs a simulation of its own: the numerical autopsy belongs to the
 * Planner, which owns the engine, the gate and the receipt.
 *
 * ## Why the mode banner is derived from the analysis and not from the link
 *
 * This page used to print, whenever a link carried a result, *"Opened from a Planner result
 * for {pool} on {date}. The assumptions below are the ones that result named."* Measured on
 * the live page with a link for a research-only pool, that sentence rendered directly above a
 * panel headed **"Qualitative analysis"** with no assumptions panel beneath it. The page
 * asserted evidence it was not showing — including for a link naming a different pool
 * entirely.
 *
 * The banner is now `modeBanner(analysis)`, which reads the mode `analyzeStrategy` actually
 * returned. A link whose assumptions were not applied cannot announce that they were, and
 * `linkNotice` says separately what happened to the link.
 *
 * ## Why this file is a shell
 *
 * The page owns one decision — which state to render — and `AutopsyBodies.tsx` and
 * `AutopsyPanels.tsx` own what each state says. Resolving the subject is `useAutopsySubject`,
 * because that is four sources agreeing rather than a rendering decision.
 */
import { useAutopsySubject } from "./useAutopsySubject.js";
import { StrategyAnalysisView } from "./AutopsyPanels.js";
import { LiveBody, MalformedLink } from "./AutopsyBodies.js";
import { linkPoolOf } from "./autopsy-link.js";
import { PoolPicker } from "./PoolPicker.js";
import { ResearchBack, ResearchModuleShell } from "./ResearchShell.js";

export function StrategyAutopsyPage({ query }: { readonly query: string }) {
  const subject = useAutopsySubject(query);

  return (
    <ResearchModuleShell
      module="Strategy Autopsy"
      title="Analyze LP Strategy Assumptions"
      lede={
        "Inspect what an LP strategy assumes and how range width trades off fee capture " +
        "against exit risk. This is analytical research, not investment advice."
      }
    >
      {subject.showPicker ? <PoolPicker rows={subject.rows} onSelect={subject.select} /> : null}

      <AutopsyBody subject={subject} />

      <ResearchBack />
    </ResearchModuleShell>
  );
}

/**
 * Which body state to render.
 *
 * Five named states rather than a nested ternary chain: a link this module could not read, a
 * committed pool with a finished analysis, a pool the catalogue does not hold whose live record
 * was read, a live read in flight or failed, and no pool chosen at all.
 */
function AutopsyBody({ subject }: { readonly subject: ReturnType<typeof useAutopsySubject> }) {
  const { target, row, analysis, livePool, live } = subject;
  const linkPool = linkPoolOf(target);

  if (target?.kind === "malformed") return <MalformedLink reason={target.reason} />;
  if (row !== null && analysis !== null) {
    return <StrategyAnalysisView analysis={analysis} linkPool={linkPool} />;
  }
  if (livePool !== null) return <LiveBody pool={livePool} live={live} linkPool={linkPool} />;

  return <p className="ui-hint">Select a pool above to begin strategy analysis.</p>;
}
