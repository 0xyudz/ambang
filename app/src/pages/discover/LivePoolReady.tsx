/**
 * The live pool page once the read has settled: the committed page's arrangement, over a live record.
 *
 * ## Why this is the same composition as `PoolDetailLoaded`
 *
 * A reader who opens a live pool and then a committed one must not be able to tell the two apart
 * by their furniture. The committed page's order is the design sheet's order — four KPI cards, a
 * wide chart beside a passport, three fact cards, the closing verdict, the two scans, the day
 * list — and every one of those parts has a live counterpart built from the same shared
 * components. What differs is the *source* of the readings, never the shape of the page.
 *
 * ## Why the source note sits directly under the KPI row
 *
 * The committed page opens with the four KPI cards, and the design sheet puts them directly under
 * the head — so this page does too, and the two pages read as one product. The origin note follows
 * immediately, before the chart, the passport and the fact cards, because a reader who scans
 * figures first will assume they are live. On a cached response the same slot says "Cached live
 * data", so a cached reading cannot borrow the word "live" by being displayed in the same place.
 *
 * ## Why the honesty furniture below the figures is kept
 *
 * The committed page ends with a day list and a receipt footer. A live page has neither, and the
 * four things it says instead are each a boundary: what the reading supports, what the response is
 * missing, that no day was ever recorded, and the research doors — one of them closed with the
 * reason stated. Dropping any of them would make this page look more capable than it is.
 */
import { KpiRow } from "../../components/Kpi.js";
import { FactCard } from "./FactCard.js";
import { LiveChartCard } from "./LiveChartCard.js";
import { LiveDays } from "./LiveDays.js";
import { LiveObservations } from "./LiveObservations.js";
import { LivePassportCard } from "./LivePassportCard.js";
import { LivePoolDoors } from "./LivePoolDoors.js";
import { LiveSourceNote } from "./LiveSourceNote.js";
import { PoolCoverage } from "./PoolCoverage.js";
import { PoolLiquidityPanel } from "./PoolLiquidityPanel.js";
import { TokenSeriesPanel } from "./TokenSeriesPanel.js";
import { sourceLines } from "./live-detail-figures.js";
import { liveIdentityFacts, liveMetricFacts, liveRecordedFacts } from "./live-facts.js";
import { liveKpis } from "./live-kpis.js";
import { tokenOfPool } from "./token-of-pool.js";
import type { PoolLiquidity } from "./usePoolLiquidity.js";
import type { TokenSeries } from "./useTokenSeries.js";
import type { MarketPoolRecord } from "../../state/market-client.js";

export function LivePoolReady({
  pool,
  record,
  liquidity,
  tokenSeries,
}: {
  readonly pool: string;
  readonly record: MarketPoolRecord;
  readonly liquidity: PoolLiquidity;
  readonly tokenSeries: TokenSeries;
}) {
  return (
    <>
      <KpiRow items={liveKpis(record)} />

      <LiveSourceNote record={record} provenance={sourceLines(record.provenance)} />

      <div className="ui-split ui-split--aside">
        <LiveChartCard candles={record.ohlcv.present ? record.ohlcv.value : []} />
        <LivePassportCard pool={pool} />
      </div>

      <FactRow record={record} />

      <LiveObservations record={record} />

      <PoolCoverage pool={pool} detail="verdict" />

      <LiveDays record={record} />

      {/*
        The research doors. They answer a different question from the actions above — "what can
        I do with this pool" rather than "where do I go from here" — and one of them is a closed
        door with a reason rather than a link. No execution door appears: `research-only` opens
        none, and the Planner control inside is disabled with the reason stated.
      */}
      <LivePoolDoors record={record} />

      {/*
        Liquidity events behind a button. They explain how this pool's depth got here rather
        than what it is worth now, and CoinGecko tracks them for two Solana DEXes only — so
        reading them on mount would spend a call per page to learn that most pools have no
        coverage. The DEX comes from the record the detail read already returned.
      */}
      <PoolLiquidityPanel
        pool={pool}
        dexId={record.dex.present ? record.dex.value : null}
        liquidity={liquidity}
      />

      {/*
        The token series last, behind its own button. It answers "what did this asset do across
        every venue" rather than "what is this pool worth", and its candles come from a pool
        CoinGecko picks and does not name — so the panel leads with what it is not. The token
        address is the record's base token; a record whose base token was not reported offers no
        button and says why.
      */}
      <TokenSeriesPanel token={tokenOfPool(record)} series={tokenSeries} />
    </>
  );
}

/** The three fact cards, in the committed page's order and with its icons. */
function FactRow({ record }: { readonly record: MarketPoolRecord }) {
  return (
    <div className="ui-grid ui-grid--wide">
      <FactCard
        id="identity-heading"
        title="Pool identity"
        icon="grid"
        facts={liveIdentityFacts(record)}
      />
      <FactCard
        id="metrics-heading"
        title="Market metrics"
        icon="percent"
        facts={liveMetricFacts(record)}
      />
      <FactCard
        id="recorded-heading"
        title="What the response contains"
        icon="layers"
        facts={liveRecordedFacts(record)}
      />
    </div>
  );
}

