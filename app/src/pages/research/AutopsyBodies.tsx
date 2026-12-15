/**
 * The body of the Strategy Autopsy page, in each of the five states it can be in.
 *
 * ## Why these are their own module
 *
 * The page owns one decision — which state to render — and this module owns what each state
 * says. Held together the page was over the architecture size limit, and that limit is a
 * proxy for "this file answers more than one question": the page's question is "which pool,
 * and is there a record", while each body's question is "what does a reader need to know
 * here". Those are different, so they are different files.
 *
 * ## Why the live states are separate from the "not recorded" state
 *
 * A pool the catalogue does not hold is not thereby unknown. The market service can describe
 * it, and the analysis then states three facts and four reasoned unknowns. So `LiveBody` is
 * tried first, and `UnrecordedPool` is reached only when there is genuinely nothing to
 * describe. Collapsing the two would tell a reader their pool has no identity when the truth
 * is that the page could not read one.
 */
import { analyzeLiveStrategy } from "./strategy-live-only.js";
import { StrategyAnalysisView } from "./AutopsyPanels.js";
import type { LiveOnlyState } from "./useLiveOnlyPool.js";

/**
 * The live-only branch: a read in flight, a failed read, or a finished live analysis.
 *
 * A failure keeps the address and says what kind of failure it was. It does not fall back to
 * the "not in the catalogue" sentence, because that sentence asserts the pool has no
 * identity — and a bridge that could not be reached has established nothing about the pool.
 */
export function LiveBody({
  pool,
  live,
  linkPool,
}: {
  readonly pool: string;
  readonly live: LiveOnlyState;
  readonly linkPool: string | null;
}) {
  if (live.status === "loading" || live.status === "idle") {
    return (
      <p className="ui-hint">
        Reading live market data for <span className="research-table__pool-address">{pool}</span>…
      </p>
    );
  }

  if (live.status === "failed") return <LiveFailure pool={pool} live={live} />;

  const analysis = analyzeLiveStrategy(live.record);
  if (analysis === null) return <UnrecordedPool pool={pool} />;

  return <StrategyAnalysisView analysis={analysis} linkPool={linkPool} />;
}

/**
 * A live read that did not produce a record.
 *
 * The second sentence is the load-bearing one: a reader who sees only "could not be read"
 * will reasonably conclude the pool does not exist, and the two facts are unrelated.
 */
function LiveFailure({
  pool,
  live,
}: {
  readonly pool: string;
  readonly live: Extract<LiveOnlyState, { readonly status: "failed" }>;
}) {
  return (
    <div className="research-panel">
      <p className="ui-hint ui-hint--warning">
        Live market data for <span className="research-table__pool-address">{pool}</span> could
        not be read. {live.error}
      </p>
      <p className="ui-hint ui-hint--muted">
        This is a fact about the market service, not about the pool: nothing here says the pool
        does not exist.
      </p>
    </div>
  );
}

/**
 * A pool with neither a committed record nor a live one.
 *
 * Reachable when the live read produced no record at all. It stays because "the catalogue
 * does not hold this address" is still a true sentence about the catalogue, and a reader who
 * reaches it should be told which address produced it.
 */
export function UnrecordedPool({ pool }: { readonly pool: string }) {
  return (
    <p className="ui-hint">
      Pool <span className="research-table__pool-address">{pool}</span> is not in the committed
      catalogue and no live market record could be read for it, so Strategy Autopsy has nothing
      to describe.
    </p>
  );
}

/**
 * A link this module could not read.
 *
 * Rendered instead of a picker, because offering a pool chooser underneath an unusable link
 * would let the reader believe the link had been understood and merely needed a pool.
 */
export function MalformedLink({ reason }: { readonly reason: string }) {
  return (
    <div className="research-panel">
      <p className="ui-hint ui-hint--warning">{reason}</p>
      <p className="ui-hint ui-hint--muted">
        Open Strategy Autopsy from a Planner result, or from a pool&apos;s live page, to analyse
        a pool&apos;s assumptions.
      </p>
    </div>
  );
}
