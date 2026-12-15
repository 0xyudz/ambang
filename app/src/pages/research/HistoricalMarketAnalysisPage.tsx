/**
 * Historical Market Analysis — research workspace.
 *
 * A user opens this from Research for a chosen pool, picks one of the ranges the bridge can
 * genuinely satisfy, and reads real OHLCV, volume, trade activity, and coverage. Nothing here
 * is fabricated and no range implies more than the API returned.
 *
 * ## Why the range control re-fetches instead of re-slicing
 *
 * The range is applied inside `useHistoricalMarketData`, which stores the range the data on
 * screen was cut with. The alternative — slicing a cached response in the component — would put
 * the rule "which candles belong to this range" in two places (the hook and the page), and the
 * second copy is the one that goes stale.
 *
 * Because the state carries its own `range`, the coverage panel prints the range the figures
 * beside it were cut with, so a reader never has to infer from the select's position which slice
 * they are looking at.
 *
 * ## Why this file is a shell
 *
 * It owns one decision — which state to render — and the parts are components: the range
 * control, the ready panels, and the two pre-data messages. Each can be read and rendered on
 * its own, and the page stays inside the architecture size limit.
 */
import { useEffect, useState } from "react";
import { Blocked } from "../../components/Blocked.js";
import { Loading } from "../../components/Loading.js";
import { useDiscover } from "../discover/useDiscover.js";
import { poolHref } from "../discover/card-links.js";
import { DEFAULT_RANGE, useHistoricalMarketData } from "./useHistoricalMarketData.js";
import { historicalSourceOf, readsDetailRecord } from "./historical-source.js";
import { LiveHistoricalPage } from "./LiveHistoricalPage.js";
import { NoPool } from "./HistoricalMessages.js";
import { RangeSelector } from "./RangeSelector.js";
import { ReadyPanels } from "./ReadyPanels.js";
import { ResearchBack, ResearchModuleShell } from "./ResearchShell.js";
import type { TimeRange } from "./useHistoricalMarketData.js";

export function HistoricalMarketAnalysisPage({
  poolAddress,
}: {
  readonly poolAddress: string | null;
}) {
  const { rows } = useDiscover();
  const [selectedRange, setSelectedRange] = useState<TimeRange>(DEFAULT_RANGE);

  // One decision, one value. The branch below and the effect below both read this, so they cannot
  // disagree about whether this address is in the committed catalogue — which is exactly how the
  // wasted `/api/market/pool` read survived: `rows.find` returns `undefined`, and a gate written as
  // `pool !== null` stayed open for it. See `historical-source.ts`.
  const source = historicalSourceOf(poolAddress, rows);
  const historical = useHistoricalMarketData(poolAddress);
  const { fetch } = historical;

  // ## Why only the committed branch fetches
  //
  // A live-only pool is answered by `/api/market/history` inside `LiveHistoricalPage`. Running this
  // effect for it issued a `/api/market/pool` read whose result was discarded by the branch below —
  // a metered upstream call per page view that no reader ever saw. Measured in a browser before the
  // fix: 2× `/history` (StrictMode) plus 2× `/pool`; after: 2× `/history` only.
  const shouldFetch = readsDetailRecord(source);

  useEffect(() => {
    if (!shouldFetch) return;
    fetch(selectedRange);
  }, [fetch, selectedRange, shouldFetch]);

  if (source.kind === "none") return <NoPool />;
  // A pool outside the committed catalogue is not refused: it has candles, and the
  // registry decides execution, not research. See `LiveHistoricalPage`.
  if (source.kind === "live") {
    return <LiveHistoricalPage poolAddress={source.poolAddress} />;
  }

  const { row } = source;

  return (
    <ResearchModuleShell
      module="Historical Market Analysis"
      title="Historical Market Analysis"
      trail={[
        { label: "Research", href: "#/research" },
        { label: row.entry.name, href: poolHref(row.entry.pool) },
      ]}
      lede={
        "Explore the recorded price, volume and trade activity behind this pool, and the coverage " +
        "of the window it was read from. Derived figures say so; a missing hour is a gap, never a zero."
      }
      controls={<RangeSelector selected={selectedRange} onSelect={setSelectedRange} />}
    >
      <HistoricalState historical={historical} pool={row.entry.pool} />
      <ResearchBack />
    </ResearchModuleShell>
  );
}

/**
 * The load state, as four named branches.
 *
 * Three states rather than a chain of `&&`s: idle (nothing has happened yet), loading, error,
 * and ready. Idle renders nothing, which is correct — the effect above starts the fetch on the
 * first paint, so an idle frame is a single render and not a state the reader sees.
 *
 * ## Why the failure is a `Blocked` card and not a red paragraph
 *
 * The whole page is the read: if `/api/market/pool` refuses, there is no window, no candle, no
 * figure and no chart, and a one-line alert left the reader on a page that looked like a screen
 * with nothing on it. `Blocked` carries the four things this state owes them — what failed, the
 * reason as the bridge worded it, what was *not* measured, and the two ways forward — and it
 * carries them in the same card shape the rest of the page uses.
 */
function HistoricalState({
  historical,
  pool,
}: {
  readonly historical: ReturnType<typeof useHistoricalMarketData>;
  readonly pool: string;
}) {
  const { state } = historical;

  if (state.status === "loading") return <Loading>Loading observed market data…</Loading>;

  if (state.status === "error") {
    return (
      <Blocked
        title="The observed window could not be read"
        message={state.error}
        note={
          "No candle, trade or coverage figure on this screen was computed. This is a problem " +
          "reading the market bridge, not a finding about the pool."
        }
        ways={[
          { href: poolHref(pool), label: "Open the pool" },
          { href: "#/research", label: "Back to Research" },
        ]}
      />
    );
  }

  if (state.status === "ready") return <ReadyPanels state={state} pool={pool} />;

  return null;
}

