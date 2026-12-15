/**
 * Data Coverage & Confidence — what has actually been recorded, and what that does not say.
 *
 * ## Why the screen is an inventory and not a score
 *
 * The mockup is titled with a confidence percentage and leads with a coverage meter. Both would
 * be claims about the *pool*: how well Ambang knows it, how much it can be trusted. What this
 * build actually knows is a list of files — a snapshot with so many candles, an hourly series or
 * none, an exit scan or none, a wrapper basis scan or none — and a list of files is not a score.
 * The mockup's meter is therefore drawn at the design's size with a visible reason, and the four
 * real figures sit above it.
 *
 * ## Why freshness is stated as a timestamp
 *
 * The deployment decides whether evidence is fresh enough to authorize a run, and it decides by
 * refusing the run with a rule id. A screen that computed an age and coloured it green would be a
 * second authority, and the two would disagree the first time an operator changed the policy. So
 * the recorded instant is printed, the newest candle date is printed beside it, and the card says
 * who decides what the age means.
 *
 * ## Why this screen needs a snapshot but no authorization
 *
 * Coverage is a property of committed files. A pool Ambang may not simulate can still have every
 * recording, and a pool it may simulate can have none — the two are independent, and the landing
 * page already says so in three separate lines. This screen reads the files and asks the
 * classifier nothing.
 */
import { parseIntelligenceQuery } from "../intelligence-query.js";
import { SubScreenFailure, SubScreenLoading, SubScreenNoPool } from "../SubScreenStates.js";
import { useIntelligence } from "../useIntelligence.js";
import { COPY, CoverageBody, noSnapshot } from "./CoverageBody.js";
import type { IntelligenceState } from "../useIntelligence.js";

export function CoveragePage({ query }: { readonly query: string }) {
  const parsed = parseIntelligenceQuery(query);
  const state = useIntelligence(parsed.pool, parsed.request?.date ?? null);

  if (parsed.pool === null) return <SubScreenNoPool copy={COPY} />;

  return <CoverageView state={state} pool={parsed.pool} />;
}

/**
 * The three states before there is a snapshot to inventory.
 *
 * An empty catalogue is reported as a failure rather than as a loading state: a screen whose
 * whole content is a list of committed files has nothing to say when there are none, and the
 * message names the command that would produce one.
 */
function CoverageView({
  state,
  pool,
}: {
  readonly state: IntelligenceState;
  readonly pool: string;
}) {
  if (state.status === "loading") {
    return (
      <SubScreenLoading copy={COPY} pool={pool} message={`Reading the committed files for ${pool}…`} />
    );
  }
  if (state.status === "error") {
    return <SubScreenFailure copy={COPY} pool={pool} message={state.message} />;
  }
  if (state.status === "empty") {
    return <SubScreenFailure copy={COPY} pool={pool} message={noSnapshot(pool)} />;
  }

  return <CoverageBody state={state} />;
}
