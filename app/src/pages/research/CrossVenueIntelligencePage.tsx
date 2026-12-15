/**
 * Cross-Venue Intelligence — research workspace for pool comparison.
 *
 * Users select a token pair, inspect the matching pools, and read which metrics are
 * genuinely comparable and which are not.
 *
 * This is analytical comparison, not investment recommendation.
 *
 * ## Why a live pool can be one of the sides now
 *
 * This page used to compare only pools in `data/index.json`, and the pool page's own door had to
 * tell the reader their address could not appear. Both halves of the comparison read catalogue
 * shapes: `matchPoolsToPair` filters on `row.symbols`, and `verifyIdentity` looked mints up in
 * `data/tokens.json`. A live record carries its own token addresses and its own pair, so the gate
 * was a property of the shapes, not of the comparison.
 *
 * A live pool now arrives as `?pool=…`, is read once, and joins as a side whose `source` is `live`.
 * The table prints that source per column, because a live side carries figures a committed side
 * cannot have and lacks a mechanism, a fee tier and a series that a committed side does.
 *
 * ## Why the page is a shell and the parts are components
 *
 * The page owns one thing: which state to render. The candidate note, the pair picker, the table
 * and the legend are separate so each can be read — and tested — without the others, and so the
 * verdict wording lives beside the verdict type rather than in the middle of a table.
 */
import { Loading } from "../../components/Loading.js";
import {
  CandidateNote,
  ComparisonView,
  PairSelector,
} from "./CrossVenuePanels.js";
import { candidateProblem, useCrossVenueIntelligence } from "./useCrossVenueIntelligence.js";
import { ResearchBack, ResearchModuleShell } from "./ResearchShell.js";

export function CrossVenueIntelligencePage({
  pool,
}: {
  /** The live pool the reader arrived from, if any. Becomes one side of the comparison. */
  readonly pool: string | null;
}) {
  const intelligence = useCrossVenueIntelligence(pool);
  const { candidate } = intelligence;

  return (
    <ResearchModuleShell
      module="Cross-Venue Intelligence"
      title="Compare Pools Across Venues"
      lede={
        "Select a token pair to see the pools that match it, from the committed catalogue and " +
        "from the live market service. Every metric is judged on its own: whether enough pools " +
        "report it, in the same unit, over the same window, with a verified token identity."
      }
    >
      <CandidateNote candidate={candidate} problem={candidateProblem(candidate)} />
      <ComparisonBody intelligence={intelligence} />
      <ResearchBack />
    </ResearchModuleShell>
  );
}

/**
 * The comparison state, in each of the five shapes it can take.
 *
 * A separate component so the page above is a layout: reading it top to bottom tells a reader
 * where the header, the note, the body and the actions are, without a chain of conditionals in
 * between.
 */
function ComparisonBody({
  intelligence,
}: {
  readonly intelligence: ReturnType<typeof useCrossVenueIntelligence>;
}) {
  const { state } = intelligence;

  if (state.status === "idle") return <Loading>Reading the committed catalogue…</Loading>;

  if (state.status === "selecting") {
    return <PairSelector pairs={state.pairs} onSelect={intelligence.selectPair} />;
  }

  if (state.status === "loading") {
    return (
      <Loading>
        Loading market data for {state.pair.base}/{state.pair.quote}…
      </Loading>
    );
  }

  if (state.status === "ready") return <ComparisonView comparison={state.comparison} />;

  return (
    <p className="ui-empty ui-empty--error" role="alert">
      {state.error}
    </p>
  );
}

