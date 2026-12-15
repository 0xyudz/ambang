/**
 * The Intelligence page: what is known about one pool, and where to go next.
 *
 * ## Why the branch decision is a module
 *
 * The page owns two hooks and a view toggle, so its branches can only be reached by mounting
 * React and stubbing the network — which is where a state goes missing. `intelligenceScreen`
 * turns the two loads into one named value, and `IntelligenceScreenView` renders it. Every
 * branch is therefore a case a test can name without a DOM.
 *
 * ## Why the failed live read is a page and not a fallback
 *
 * A pool outside the committed catalogue is read live. When that read fails the reader still
 * needs to know which pool failed and why; the old catch-all rendered only a `Back to Discover`
 * link, so a 500 and a malformed payload both produced a page that said nothing had happened.
 *
 * ## Why the component is split in two
 *
 * One function that both calls the hooks and branches on their results had nine paths, which is
 * over the complexity budget and — more to the point — was the shape in which the final
 * `return` became a catch-all nobody reviewed. The hooks stay here; the render is a pure
 * function of the screen value and the parsed link.
 */
import { useState } from "react";

import { Loading } from "../../components/Loading.js";
import { IntelligenceBody } from "./IntelligenceBody.js";
import { IntelligenceFailure, IntelligenceNoPool } from "./IntelligenceStates.js";
import { LiveIntelligenceBody } from "./LiveIntelligenceBody.js";
import { intelligenceScreen } from "./intelligence-screen.js";
import { parseIntelligenceQuery } from "./intelligence-query.js";
import { useIntelligence } from "./useIntelligence.js";
import { useLiveIntelligence } from "../../state/market-intelligence.js";
import type { IntelligenceQuery } from "./intelligence-query.js";
import type { IntelligenceScreen } from "./intelligence-screen.js";
import type { ViewMode } from "../../components/ViewToggle.js";

export function IntelligencePage({ query }: { readonly query: string }) {
  const parsed = parseIntelligenceQuery(query);
  const committed = useIntelligence(parsed.pool, parsed.request?.date ?? null);
  const live = useLiveIntelligence(committed.status === "empty" ? parsed.pool : null);
  const [mode, setMode] = useState<ViewMode>("basic");
  const screen = intelligenceScreen({ committed, live, pool: parsed.pool });

  return (
    <IntelligenceScreenView
      screen={screen}
      parsed={parsed}
      query={query}
      mode={mode}
      onChange={setMode}
    />
  );
}

/**
 * One screen value, rendered.
 *
 * Each branch is a distinct page shape rather than a variation on one: a loading line, a failure
 * with its subject, the committed body, the live body, and the bare route with nothing to be
 * about. Nothing falls through to a default, because a default is what the failed read used to
 * land in.
 */
function IntelligenceScreenView({
  screen,
  parsed,
  query,
  mode,
  onChange,
}: {
  readonly screen: IntelligenceScreen;
  readonly parsed: IntelligenceQuery;
  /**
   * The route's own query string — `parseRoute`'s, with no leading `?`.
   *
   * Threaded down rather than read from `window` at the leaf: the page is a pure function of the
   * route it was handed, and the dashboard's section index has to reattach the *same* query the
   * page was routed with. Reading `window.location.search` in the dashboard would have been a
   * second convention for the same string, and it is a bug the first attempt at this fix shipped:
   * `#/intelligence` + `?pool=…` is not `#/intelligence?pool=…`, and the latter's separator is
   * `parseRoute`'s to drop, not the caller's to re-add.
   */
  readonly query: string;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  if (screen.kind === "loading") return <Loading>{screen.message}</Loading>;
  if (screen.kind === "error" || screen.kind === "live-failed") {
    return <IntelligenceFailure screen={screen} />;
  }
  if (screen.kind === "no-pool") return <IntelligenceNoPool />;
  if (screen.kind === "live") {
    return (
      <LiveIntelligenceBody
        record={screen.record}
        pool={parsed.pool}
        mode={mode}
        onChange={onChange}
      />
    );
  }

  return (
    <IntelligenceBody
      state={screen.state}
      parsed={parsed}
      query={query}
      mode={mode}
      onChange={onChange}
    />
  );
}
