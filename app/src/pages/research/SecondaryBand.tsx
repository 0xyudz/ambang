/**
 * The two cards below the design's bands: what the window traded, and what was actually recorded.
 *
 * ## Why these are still on the page
 *
 * Neither appears in the design sheet, and both are load-bearing honesty. The coverage rows state
 * which window the figures beside them were cut with and whether the read is fresh — the module's
 * own docstring calls that the first thing a reader should learn. The trade tape is a separate
 * measurement from the candles (a few hours against ~48), and dropping it would remove a research
 * capability the product has.
 *
 * So they are kept, at the bottom, at the design's own band weights: the inventory wide, the tape
 * narrow with its table behind a disclosure. A reader who came for the picture is not stopped by
 * them, and a reader checking the work finds them where evidence belongs.
 *
 * ## Why the trade table is behind a `<details>`
 *
 * It is up to fifty rows of five columns. Open by default it would dominate a page whose subject is
 * a price window, and the counts above it are what a reader actually compares. The summary states
 * the cap and the dash rule, so nothing is hidden behind the disclosure that a reader needs in
 * order to read the counts.
 */
import { Icon } from "../../components/Icon.js";
import { CoverageIssues, CoverageNotes, CoverageRows } from "./CoverageRows.js";
import { FactList } from "./HistPanel.js";
import { TradePanel } from "./HistTrades.js";
import { formatUsdCompact } from "../../../../core/format/usd.js";
import { volumeTotals } from "./hist-facts.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { CoverageData } from "./CoverageRows.js";
import type { MarketTrade } from "../../../../core/types/market-data.js";

export function SecondaryBand({
  coverage,
  trades,
  tradeReason,
  candles,
}: {
  readonly coverage: CoverageData;
  readonly trades: readonly MarketTrade[] | null;
  readonly tradeReason: string | null;
  readonly candles: readonly Candle[];
}) {
  return (
    <div className="hist-band hist-band--secondary ui-split ui-split--aside">
      <CoverageCard data={coverage} />
      <VolumeAndTradesCard trades={trades} tradeReason={tradeReason} candles={candles} />
    </div>
  );
}

/** The six coverage rows, the bridge's caveats, and what the panel does not prove. */
function CoverageCard({ data }: { readonly data: CoverageData }) {
  return (
    <section className="ui-card hist-coverage" aria-labelledby="hist-coverage-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="hist-coverage-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="shield" />
          </span>
          Data coverage &amp; provenance
        </h2>
        <span className="ui-tag">{data.range.name}</span>
      </div>

      <CoverageRows data={data} />
      <CoverageIssues data={data} />
      <CoverageNotes />
    </section>
  );
}

/**
 * What the candles traded, and the trades the tape observed.
 *
 * The volume figures and the trade counts are deliberately in one card and not merged into one
 * total: candles and the trade tape are two windows of different lengths, so adding their counts
 * would be adding measurements of different spans.
 */
function VolumeAndTradesCard({
  trades,
  tradeReason,
  candles,
}: {
  readonly trades: readonly MarketTrade[] | null;
  readonly tradeReason: string | null;
  readonly candles: readonly Candle[];
}) {
  const totals = volumeTotals(candles);

  return (
    <section className="ui-card hist-tape" aria-labelledby="hist-tape-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="hist-tape-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="layers" />
          </span>
          Volume &amp; trades
        </h2>
        <span className="ui-tag">candles, then tape</span>
      </div>

      {totals === null ? (
        <p className="ui-hint ui-hint--muted">
          The response carried no candle, so there is no volume to report for this range.
        </p>
      ) : (
        <FactList
          facts={[
            { label: "Total traded", value: formatUsdCompact(totals.total) },
            { label: "Average candle", value: formatUsdCompact(totals.average) },
            { label: "Busiest candle", value: formatUsdCompact(totals.max) },
            { label: "Quietest candle", value: formatUsdCompact(totals.min) },
          ]}
        />
      )}

      <TradePanel trades={trades} reason={tradeReason} />
    </section>
  );
}
