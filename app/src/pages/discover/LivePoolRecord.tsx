/**
 * One live pool's market data, as the detail page shows it.
 *
 * ## Why this is not `PoolRecord`
 *
 * `PoolRecord` reads a committed snapshot and classifies it. A live record has no
 * snapshot and no evidence, so rendering it through that component would either
 * invent a capability or print a page of em dashes. This card prints exactly the
 * fields the market-data contract carries, each one `—` with a reason when absent.
 *
 * ## Why the capability is `research-only`
 *
 * `liveCapability` runs the same constructor the live card uses, so a live reading cannot
 * become a granted simulation by being displayed on a bigger page. It is `research-only`
 * with the reason that this is market data and not evidence — accurate, because this page
 * renders price, liquidity, volume, trade counts and creation date from a real response.
 * Until Phase 10.9.8 it said `data-unavailable`, which contradicted the figures below it.
 *
 * ## Why the source panel sits above the figures
 *
 * A reader who scans the numbers first will assume they are live. Origin, freshness,
 * completeness and provenance are therefore stated before the first figure, and a
 * cached reading says so in the same visual position.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { FigureItem } from "./figure-item.js";
import { LivePoolLogos } from "./LivePoolLogos.js";
import { liveCapability } from "./LivePoolCard.js";
import { dexLabel } from "./card-links.js";
import {
  createdFigure,
  pairFigure,
  sourceLines,
  venueFigure,
} from "./live-detail-figures.js";
import {
  activityFigure,
  freshnessDetail,
  freshnessLabel,
  liveFeeFigure,
  originDetail,
  originHeading,
  priceFigure,
  recordCompleteness,
  usdFigure,
} from "./live-figures.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export function LivePoolRecord({ record }: { readonly record: MarketPoolRecord }) {
  return (
    <article className="ui-card pool-card pool-card--research-only">
      <RecordHead record={record} />
      <p className="pool-card__detail">
        Market data is a reading, not technical evidence. No snapshot and no registry
        entry are committed for this pool, so Ambang cannot run a simulation or issue a
        receipt.
      </p>
      <Source record={record} />
      <Figures record={record} />
      <footer className="ui-card__foot">
        <p className="pool-card__unavailable">
          No simulation link and no receipt: market data cannot authorise a run.
        </p>
      </footer>
    </article>
  );
}

/**
 * The card's head: the pair's discs, the name, the venue and the capability chip.
 *
 * ## Why the discs were missing here
 *
 * `LivePoolLogos` reads both token resources off the record, so a live detail read already has
 * the artwork in hand and nothing had to be fetched. The live *card* drew the discs and this
 * page did not, which made the same pool look like a different product depending on which screen
 * the reader arrived from. The absence was an omission rather than a decision.
 */
function RecordHead({ record }: { readonly record: MarketPoolRecord }) {
  const capability = liveCapability();
  const name = record.name.present ? record.name.value : record.poolAddress;
  const venue = record.dex.present ? dexLabel(record.dex.value) : "Venue not reported";

  return (
    <header className="ui-card__head">
      <h2 className="ui-card__title">
        <LivePoolLogos record={record} />
        {name}
      </h2>
      <p className="pool-card__venue">
        {venue} · {originHeading(record.origin)} · {record.network}
      </p>
      <CapabilityStatus state={capability.state} hint={capability.reason} />
    </header>
  );
}

/** The fields the market-data contract carries, each with its own absence sentence. */
function Figures({ record }: { readonly record: MarketPoolRecord }) {
  return (
    <div className="ts-comp pool-card__figures">
      <FigureItem label="Token pair" figure={pairFigure(record.name)} />
      <FigureItem label="Network" figure={record.network} />
      <FigureItem label="DEX" figure={venueFigure(record.dex)} />
      <FigureItem label="Price" figure={priceFigure(record.priceUsd)} />
      <FigureItem label="Liquidity" figure={usdFigure(record.liquidityUsd, "liquidity")} />
      <FigureItem label="24h volume" figure={usdFigure(record.volumeUsd24h, "volume")} />
      <FigureItem label="24h trades" figure={activityFigure(record)} />
      <FigureItem label="Fee tier" figure={liveFeeFigure(record.poolFeePercentage)} />
      <FigureItem label="Pool created" figure={createdFigure(record.poolCreatedAt)} />
    </div>
  );
}

/**
 * Where the figures came from and when they were read.
 *
 * `role="note"` rather than a heading: this qualifies the card rather than starting a
 * new section, and a reader navigating by headings should not stop here.
 */
function Source({ record }: { readonly record: MarketPoolRecord }) {
  return (
    <div className="live-source" role="note">
      <p className="live-source__head">
        <span className="live-source__origin">{originHeading(record.origin)}</span>
        <span className="live-source__freshness">{freshnessLabel(record.freshness)}</span>
      </p>
      <p className="live-source__detail">{originDetail(record.origin)}</p>
      <p className="live-source__detail">{freshnessDetail(record.freshness)}</p>
      <p className="live-source__detail">{recordCompleteness(record.completeness)}</p>
      {sourceLines(record.provenance).map((line) => (
        <p key={line} className="live-source__detail">
          {line}
        </p>
      ))}
      <p className="live-source__detail live-source__address">{record.poolAddress}</p>
    </div>
  );
}
