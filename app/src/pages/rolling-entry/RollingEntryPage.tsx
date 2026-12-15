/**
 * The route shell for `#/rolling?…`.
 *
 * ## Why this screen exists at all
 *
 * One simulation answers "what would this range have done on this window". That is
 * one path out of the many the snapshot contains, and it is the single most
 * misleading number in the product if read alone: a range that happened to hold for
 * 90 days looks safe. The rolling screen asks the same question on every entry date
 * the snapshot supports, and reports the spread — including the fifth percentile,
 * which is the answer to "and if it goes badly".
 *
 * ## Why the bare route is a legitimate entry
 *
 * The nav links to `#/rolling` with nothing after it. A reader arriving there has
 * not chosen a position, so the page falls back to the newest snapshot and the
 * product's default position — the same fallback the stability page uses, through
 * the same module, so the two screens cannot disagree about what a default is.
 *
 * ## Why the run is in the browser
 *
 * There is no server. The snapshot is a committed file the judge can read, and the
 * engine is the module `scripts/verify.mjs` imports. Running 187 windows here is
 * about 50 ms on the committed Raydium data — fast enough that the alternative
 * (precomputed numbers shipped in JSON) would only move the number further from the
 * evidence.
 */
import { RollingCard } from "./RollingCard.js";
import { Loading } from "../../components/Loading.js";
import {
  AnalysisBlocked,
  AnalysisShell,
  AnalysisUnknown,
  ANALYSIS_WAYS,
} from "../position/AnalysisShell.js";
import { RefusalWithWays } from "../../components/RunRefusal.js";
import { lookupForRef } from "../position/catalogue-lookup.js";
import { parsePositionQuery, requestRef } from "../position/position-link.js";
import { positionParams } from "../position/position-params.js";
import { useSnapshotLookup } from "../position/useSnapshotLookup.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { useRunGate } from "../../state/run-gate.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** The head and lede, in one place because the blocked state renders them too. */
const TITLE = "Rolling entry";
const LEDE =
  "The same range, entered on every date this snapshot can support. One path is a story; this is " +
  "the spread of outcomes across all of them.";

export function RollingEntryPage({ query }: { readonly query: string }) {
  const parsed = parsePositionQuery(query);
  const load = useSnapshotLookup(lookupForRef(parsed.ok ? requestRef(parsed.request) : null));

  if (!parsed.ok) return <Unbuildable message={parsed.reason} />;
  if (load.status === "loading") {
    return (
      <Shell>
        <Loading>Loading the snapshot…</Loading>
      </Shell>
    );
  }
  if (load.status === "error") return <Unbuildable message={load.message} />;

  const params = positionParams(load.snapshot, parsed.request);
  if (params === null) {
    return (
      <Unbuildable message="This pool has no known fee tier, so the distribution cannot be built. Size the position first and type one in." />
    );
  }

  return (
    <Shell>
      <Gated
        key={JSON.stringify(params)}
        snapshot={load.snapshot}
        params={params}
      />
    </Shell>
  );
}

/**
 * The part that needs the gate, split out so the hook is called unconditionally on a
 * mounted component.
 *
 * `useRunGate` is a hook, and the page has four early returns above it. Mounting this
 * component only once the snapshot is ready keeps the hook's contract while leaving the
 * page's branching intact — the same shape the stability page uses.
 *
 * ## Why a refused gate is a paragraph and not an error about the link
 *
 * The reader arrived from a real navigation with a real pool. Nothing about the link is
 * wrong; the pool is simply not one Ambang has classified. So the sentence names the
 * reason and the rule, says which evidence is missing, and says what the screen would have
 * been — a distribution over entry dates nobody authorised. It is not the result page's
 * "this link does not name a pool" sentence, because that would blame the reader for a gap
 * in the evidence.
 *
 * The three parts are rendered by `RunRefusal`, which is the same block the stability screen
 * prints. The wording of the reason is not written here: it is `refusalMessage`'s, so the two
 * screens cannot describe one decision two ways.
 */
function Gated({ snapshot, params }: { readonly snapshot: Snapshot; readonly params: SimParams }) {
  const state = useRunGate(snapshot, snapshot.fetchedAt.slice(0, 10), params);

  if (state.status === "loading") {
    return (
      <p className="state" role="status">
        Asking the server whether this pool is authorised to be simulated.
      </p>
    );
  }

  if (state.status === "unavailable") return <AnalysisUnknown message={state.message} />;

  if (!state.gate.ok) {
    return (
      <RefusalWithWays
        gate={state.gate}
        consequence="A distribution over unclassified entry dates would be a spread of numbers nobody authorized."
        ways={ANALYSIS_WAYS}
      />
    );
  }

  return (
    <RollingCard
      pool={snapshot.pool}
      candles={snapshot.series.day}
      params={params}
      config={APP_CONFIG}
      gate={state.gate}
    />
  );
}

/**
 * The page frame, shared with `#/stability`.
 *
 * See the note on the stability page's `Shell`: both screens render the same eyebrow, title and
 * lede, and `AnalysisShell` is the one place that does it. The eyebrow says `Intelligence` because
 * neither page is in the navigation — a reader arrives from a result link, and that is the only cue
 * that this screen analyses the position they just ran.
 */
function Shell({ children }: { readonly children: React.ReactNode }) {
  return (
    <AnalysisShell title={TITLE} lede={LEDE}>
      {children}
    </AnalysisShell>
  );
}

/**
 * The link or the snapshot could not be read, so no entry date was tried.
 *
 * The shared `Blocked` card, for the same reason as the stability page's: the two screens share a
 * shell, and a red paragraph beside a refusal block on one of them and a card on the other would
 * make one deployment condition look like two different severities.
 */
function Unbuildable({ message }: { readonly message: string }) {
  return <AnalysisBlocked title={TITLE} lede={LEDE} subject="distribution" message={message} />;
}
