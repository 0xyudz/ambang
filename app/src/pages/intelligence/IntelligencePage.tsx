/**
 * The Intelligence page: what is known about one pool, and where to go next.
 *
 * ## Live pools
 *
 * When a pool is not in the committed catalogue, the page attempts to load live market data
 * and show Trading Hours and Data Coverage panels.
 */
import { useState } from "react";

import { Loading } from "../../components/Loading.js";
import { IntelligenceBody } from "./IntelligenceBody.js";
import { LiveIntelligenceBody } from "./LiveIntelligenceBody.js";
import { parseIntelligenceQuery } from "./intelligence-query.js";
import { useIntelligence } from "./useIntelligence.js";
import { useLiveIntelligence } from "../../state/market-intelligence.js";
import type { ViewMode } from "../../components/ViewToggle.js";

// eslint-disable-next-line complexity
export function IntelligencePage({ query }: { readonly query: string }) {
  const parsed = parseIntelligenceQuery(query);
  const committed = useIntelligence(parsed.pool, parsed.request?.date ?? null);
  const live = useLiveIntelligence(committed.status === "empty" ? parsed.pool : null);
  const [mode, setMode] = useState<ViewMode>("basic");

  if (committed.status === "loading") return <Loading>Reading this pool's recorded files…</Loading>;
  if (committed.status === "error") {
    return (
      <p className="ui-empty ui-empty--error" role="alert">
        Could not read this pool: {committed.message}
      </p>
    );
  }
  if (committed.status === "ready") {
    return <IntelligenceBody state={committed} parsed={parsed} mode={mode} onChange={setMode} />;
  }

  if (live.status === "loading") return <Loading>Reading this pool's live market data…</Loading>;
  if (live.status === "ready") {
    return <LiveIntelligenceBody record={live.record} pool={parsed.pool} mode={mode} onChange={setMode} />;
  }

  return (
    <div className="ui-empty">
      <p>
        <a href="#/discover">Back to Discover</a>
      </p>
    </div>
  );
}
