/**
 * One live CoinGecko pool, as a card.
 *
 * ## Why this is a separate component from `PoolCard`
 *
 * The two cards answer different questions. `PoolCard` shows a pool Ambang has a
 * committed snapshot for, so it can print a capability, a fee tier with its
 * source, and a history depth. A live card has none of those: there is no
 * snapshot, no evidence, and no fee from the API. Rendering a live record through
 * the committed card would mean inventing every missing field or showing a card
 * that is mostly em dashes.
 *
 * ## Why the capability is `data-unavailable` and computed, not assumed
 *
 * Market data cannot authorise a simulation. The proof is structural rather than
 * a rule in this file: `capabilityOf` classifies from a `Snapshot` and a
 * `GateEvidence`, and a `MarketPoolRecord` is neither. So the state is derived by
 * calling `capabilityOf` with the honest absence of a snapshot, which produces
 * `data-unavailable` with the reason that nothing has been recorded. When a
 * snapshot and a registry entry exist, the committed card changes state and this
 * one still cannot — because it is showing a live reading, not evidence.
 *
 * ## Why the source line is above the figures
 *
 * A reader who scans the numbers first will assume they are live. The origin,
 * the freshness and the completeness verdict are therefore stated before the
 * first figure, and a cached reading says so in the same visual position.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { CAPABILITY_DETAIL } from "../../state/capability.js";
import { capabilityOf } from "../../state/capability.js";
import { dexLabel, poolHref } from "./card-links.js";
import { FigureItem } from "./figure-item.js";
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
import type { Capability } from "../../state/capability.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** The reason a live record carries, stated once so the card and a test agree. */
export const LIVE_REASON =
  "This is a live CoinGecko reading. No snapshot and no technical evidence are " +
  "committed for this pool, so Ambang cannot classify it yet.";

/**
 * The capability a live record implies.
 *
 * Exported because it is the one place the "market data does not authorise" rule
 * becomes a value, and a test asserts it directly rather than through markup.
 */
export function liveCapability(): Capability {
  return capabilityOf({ present: false, reason: LIVE_REASON }, { registry: null, artifacts: {} }, "");
}

export function LivePoolCard({ record }: { readonly record: MarketPoolRecord }) {
  const capability = liveCapability();
  const name = record.name.present ? record.name.value : record.poolAddress;
  const venue = record.dex.present ? dexLabel(record.dex.value) : "Venue not reported";

  return (
    <article className="ui-card pool-card pool-card--data-unavailable">
      <header className="ui-card__head">
        <h2 className="ui-card__title">
          <a href={poolHref(record.poolAddress)}>{name}</a>
        </h2>
        <p className="pool-card__venue">
          {venue} · Live CoinGecko reading · {record.network}
        </p>
        <CapabilityStatus state={capability.state} hint={capability.reason} />
      </header>

      <p className="pool-card__detail">{CAPABILITY_DETAIL[capability.state]}</p>
      <SourceLine record={record} />

      <div className="ts-comp pool-card__figures">
        <FigureItem label="Price" figure={priceFigure(record.priceUsd)} />
        <FigureItem label="Liquidity" figure={usdFigure(record.liquidityUsd, "liquidity")} />
        <FigureItem label="24h volume" figure={usdFigure(record.volumeUsd24h, "volume")} />
        <FigureItem label="24h trades" figure={activityFigure(record)} />
        <FigureItem label="Fee tier" figure={liveFeeFigure(record.poolFeePercentage)} />
      </div>

      <footer className="ui-card__foot">
        <a className="pool-card__open" href={poolHref(record.poolAddress)}>
          View pool details
        </a>
        <p className="pool-card__unavailable">
          No simulation link: live market data cannot authorise a run.
        </p>
      </footer>
    </article>
  );
}

/**
 * Where the figures came from, when they were read, and what is missing.
 *
 * `role="note"` rather than a heading: this is a qualification of the card, not a
 * new section, and a reader navigating by headings should not stop here.
 */
function SourceLine({ record }: { readonly record: MarketPoolRecord }) {
  return (
    <div className="live-source" role="note">
      <p className="live-source__head">
        <span className="live-source__origin">{originHeading(record.origin)}</span>
        <span className="live-source__freshness">{freshnessLabel(record.freshness)}</span>
      </p>
      <p className="live-source__detail">{originDetail(record.origin)}</p>
      <p className="live-source__detail">{freshnessDetail(record.freshness)}</p>
      <p className="live-source__detail">{recordCompleteness(record.completeness)}</p>
      <p className="live-source__detail live-source__address">{record.poolAddress}</p>
    </div>
  );
}
