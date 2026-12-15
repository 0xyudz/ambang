/**
 * The coverage panel for a live historical read.
 *
 * ## Why this panel is not optional
 *
 * Every other figure on the page is computed from the candles, and the candles
 * cannot say how much of the requested window they represent. Measured on the live
 * endpoint: a `day` request on a deep pool returned 183 rows spanning 182 days, and
 * a pool created hours earlier returned **one** row. Rendering those two series
 * without this panel would present them identically.
 *
 * ## Why the stop reason is printed rather than summarised
 *
 * `target-reached` and `exhausted` both mean "you have what you asked for". `page-ceiling`
 * means "there is more and I stopped", and `no-progress` means the cursor stalled.
 * Collapsing all four into "complete / incomplete" would tell a reader that a
 * truncated series was the pool's whole history, which is the one claim this page
 * must never make.
 */
import type { HistoryCoverage } from "../../state/market-client.js";

/** One sentence per stop reason, in the words a reader needs. */
const STOP_REASON: Readonly<Record<string, string>> = {
  "target-reached": "The requested window was reached.",
  exhausted: "The pool has no earlier candles than these.",
  "no-progress": "Paging stopped because the cursor stopped moving. There may be more history.",
  "page-ceiling": "Paging stopped at this module's page limit. There is more history than shown.",
};

export function LiveCoveragePanel({
  coverage,
  requestedDays,
}: {
  readonly coverage: HistoryCoverage;
  readonly requestedDays: number;
}) {
  return (
    <section className="research-panel" aria-labelledby="live-coverage-title">
      <h2 className="research-panel__title" id="live-coverage-title">
        What this window actually covers
      </h2>
      <dl className="research-facts">
        <Fact label="Requested" value={`${String(requestedDays)} days of ${coverage.timeframe} buckets`} />
        <Fact label="Candles returned" value={String(coverage.candles)} />
        <Fact label="Span covered" value={spanLine(coverage.spanSeconds)} />
        <Fact label="Oldest bucket" value={instantLine(coverage.oldestTs)} />
        <Fact label="Newest bucket" value={instantLine(coverage.newestTs)} />
        <Fact label="Pages fetched" value={String(coverage.pages)} />
        <Fact label="Trade window read" value={`${String(coverage.tradesDays)} days`} />
        <Fact label="How paging ended" value={STOP_REASON[coverage.stopReason] ?? coverage.stopReason} />
      </dl>
      {coverage.reachedRequestedWindow ? null : (
        <p className="ui-hint ui-hint--warning" role="status">
          This is not the whole requested window. The figures below cover only the span stated
          above, and nothing is interpolated to fill the rest.
        </p>
      )}
    </section>
  );
}

function Fact({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

/** "182 days", "999 hours", or a dash — never "0" for an empty series. */
function spanLine(spanSeconds: number | null): string {
  if (spanSeconds === null) return "— (no candles)";
  if (spanSeconds < 3600) return `${String(Math.round(spanSeconds / 60))} minutes`;

  const hours = Math.round(spanSeconds / 3600);
  if (hours < 48) return `${String(hours)} hours`;

  return `${String(Math.round(hours / 24))} days`;
}

/** An ISO instant, or a dash. Never a fabricated date. */
function instantLine(ts: number | null): string {
  if (ts === null) return "—";
  return new Date(ts * 1000).toISOString().replace(".000Z", "Z");
}
