/**
 * Historical Market Analysis for a pool outside the committed catalogue.
 *
 * ## Why this page exists
 *
 * It replaces `NotInCatalogue`, which refused every address not in `data/index.json`.
 * That refusal made catalogue membership a gate on historical analysis, and the gate was
 * wrong: a pool Ambang has never recorded still has candles, and CoinGecko will serve
 * them. The registry decides whether *verified execution* may be recorded for a pool. It
 * has no business deciding whether a reader may look at that pool's price history.
 *
 * ## What is stated up front, and why
 *
 * Three facts are on the page before any figure: this pool has no committed snapshot, the
 * figures come from a live read, and nothing here can authorise a run. A reader who
 * scrolled straight to a chart would otherwise have no way to know the first fact — and
 * the first fact is the one that decides what they may do next.
 */
import { useEffect, useState } from "react";

import { Loading } from "../../components/Loading.js";
import { CopyableAddress } from "../discover/CopyableAddress.js";
import { LiveHistoryPanels } from "./LiveHistoryPanels.js";
import { WindowControls } from "./LiveWindowControls.js";
import { ResearchBack, ResearchModuleShell } from "./ResearchShell.js";
import { DEFAULT_DAYS, DEFAULT_TIMEFRAME, useLiveHistory } from "./useLiveHistory.js";
import type { LiveDays, LiveHistoryState, LiveTimeframe } from "./useLiveHistory.js";

export function LiveHistoricalPage({ poolAddress }: { readonly poolAddress: string }) {
  const history = useLiveHistory(poolAddress);
  const [timeframe, setTimeframe] = useState<LiveTimeframe>(DEFAULT_TIMEFRAME);
  const [days, setDays] = useState<LiveDays>(DEFAULT_DAYS);
  const { load } = history;

  useEffect(() => {
    load(DEFAULT_TIMEFRAME, DEFAULT_DAYS);
  }, [load]);

  return (
    <ResearchModuleShell
      module="Historical Market Analysis"
      title="Live pool history"
      subject={<CopyableAddress value={poolAddress} what="pool address" />}
      lede={LIVE_HISTORY_LEDE}
    >
      <WindowControls
        timeframe={timeframe}
        days={days}
        busy={history.state.status === "loading"}
        onChange={(nextTimeframe, nextDays) => {
          setTimeframe(nextTimeframe);
          setDays(nextDays);
          load(nextTimeframe, nextDays);
        }}
      />

      <HistoryBody state={history.state} days={days} />

      <ResearchBack />
    </ResearchModuleShell>
  );
}

/**
 * The three facts a reader needs before any figure.
 *
 * Stated in the lede rather than after the chart, because the first fact — no committed
 * snapshot — is the one that decides what they may do next. A reader who scrolled straight
 * to a chart would otherwise never learn it.
 */
const LIVE_HISTORY_LEDE =
  "This pool is not in the committed catalogue, so there is no snapshot and no verified " +
  "evidence for it. The candles and trades below are a live CoinGecko read. Nothing here can " +
  "authorise a simulation or a receipt.";

function HistoryBody({ state, days }: { readonly state: LiveHistoryState; readonly days: number }) {
  if (state.status === "idle") return null;
  if (state.status === "loading") return <Loading>Reading candles and trades…</Loading>;

  if (state.status === "failed") {
    return (
      <p className="ui-empty ui-empty--error" role="alert">
        Could not read this pool&rsquo;s history: {state.error}
      </p>
    );
  }

  return <LiveHistoryPanels payload={state.payload} requestedDays={days} />;
}
