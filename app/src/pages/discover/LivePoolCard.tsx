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
 * ## Why the capability is `research-only` and still cannot authorise
 *
 * Market data cannot authorise a simulation, and the proof is structural rather than a rule
 * in this file: a `MarketPoolRecord` is not a `Snapshot` and not `GateEvidence`, and
 * `classify` accepts neither. The state is `research-only` because that is what a live
 * reading is — real market data Ambang can read, with no verified evidence behind it.
 *
 * This was `data-unavailable` until Phase 10.9.8, which was wrong in the opposite direction
 * from dangerous: it told a reader there was nothing to read while the Intelligence page
 * rendered two populated panels from the same record. `data-unavailable` means "no data";
 * a live pool has data. Neither state is `simulation-available`, and only
 * `simulation-available` opens an execution door.
 *
 * ## Why the source line is above the figures
 *
 * A reader who scans the numbers first will assume they are live. The origin,
 * the freshness and the completeness verdict are therefore stated before the
 * first figure, and a cached reading says so in the same visual position.
 *
 * ## Why the logos come from the record and not from a fetch
 *
 * The mapper read both token resources from the provider's `included` array, so each
 * side carries its own `imageUrl`. `PoolLogos` — used by the committed card — takes an
 * address and fetches `data/tokens.json` because a committed row knows only its address.
 * A live record needs no such lookup, so the discs render on the first paint rather than
 * after a request. See `LivePoolLogos` for the markup they share with the committed card.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { capabilityDetail, researchOnlyCapability } from "../../state/capability.js";
import { LivePoolLogos } from "./LivePoolLogos.js";
import { LiveSourceNote } from "./LiveSourceNote.js";
import { dexLabel, poolHref } from "./card-links.js";
import { FigureItem } from "./figure-item.js";
import {
  activityFigure,
  liveFeeFigure,
  priceFigure,
  usdFigure,
} from "./live-figures.js";
import type { Capability } from "../../state/capability.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** The reason a live record carries, stated once so the card and a test agree. */
export const LIVE_REASON =
  "This is a live CoinGecko reading. It is market data, not technical evidence: no " +
  "snapshot, no registry entry and no verified on-chain capture are committed for this " +
  "pool, so Ambang can research it and estimate a position from the live series, but cannot " +
  "authorize a run or issue a receipt.";

/**
 * The capability a live record implies.
 *
 * ## Why this is `research-only` and not `data-unavailable`
 *
 * It was `data-unavailable`, produced by calling `capabilityOf` with an absent snapshot.
 * That was accurate about the *classifier* and wrong about the *product*: `data-unavailable`
 * is defined as "there is nothing to read yet", and a live CoinGecko record carries
 * liquidity, volume, price, OHLCV and trades. The Intelligence page renders Trading Hours
 * and Data Coverage panels from that same record, so the chip said "Data unavailable" above
 * two populated panels — the product contradicting itself on one screen.
 *
 * `research-only` is the honest state and the safer one: it is still not
 * `simulation-available`, and every execution door in the app opens only on
 * `simulation-available`. A live estimate is not an execution surface: it mints nothing.
 *
 * ## Why the reason is a value and a test asserts it
 *
 * This is the one place "market data does not authorize" becomes a value. A test asserts the
 * state directly rather than through markup, so a future edit that wired a live record into
 * the classifier would fail here rather than in a screenshot.
 */
export function liveCapability(): Capability {
  return researchOnlyCapability(LIVE_REASON);
}

export function LivePoolCard({ record }: { readonly record: MarketPoolRecord }) {
  const capability = liveCapability();
  const name = record.name.present ? record.name.value : record.poolAddress;
  const venue = record.dex.present ? dexLabel(record.dex.value) : "Venue not reported";

  return (
    <article className="ui-card pool-card pool-card--research-only">
      <header className="ui-card__head pool-card__head">
        <div className="pool-card__identity">
          <h2 className="ui-card__title">
            <LivePoolLogos record={record} />
            <a href={poolHref(record.poolAddress)}>{name}</a>
          </h2>
          <p className="pool-card__venue">
            {venue} · Live CoinGecko reading · {record.network}
          </p>
        </div>
        <CapabilityStatus state={capability.state} hint={capability.reason} />
      </header>

      <p className="pool-card__detail">{capabilityDetail(capability)}</p>
      <LiveSourceNote record={record} />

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
