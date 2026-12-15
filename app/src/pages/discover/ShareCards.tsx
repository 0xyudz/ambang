/**
 * The design sheet's "Trending Pools" band: three named pools, each with its own figures.
 *
 * ## Why these cards exist and what they are called instead
 *
 * The sheet heads this band "Trending Pools" and puts a 24h change on every card. Ambang cannot
 * fill either half: `trending` is a provider ranking this page did not ask for, and the pool
 * resource carries no 24h change field at all (docs/gates.md, and `live-figure`'s own note). So
 * the band is titled for what it actually is — the rows of the ranking in hand that carry the
 * most volume — and each card prints the two figures the provider did send: the 24h volume and
 * the pool's liquidity.
 *
 * Renaming the band is not a cosmetic change. "Trending" is a claim about *change over time*; a
 * list sorted by volume is a claim about *size now*. Two pools can be the largest on the page
 * and falling hard, and a card headed "Trending" would tell the reader the opposite of that.
 *
 * ## Why the cards are the ranked shares and not a second ranking
 *
 * `rankedShares` already orders the rows by the volume the KPI row summed. The cards take the
 * first three of that same list, so the card order and the distribution beside them cannot
 * disagree about which pool is biggest — which they would the moment one of the two sorted for
 * itself.
 *
 * ## Why a card links to the pool and not to the Planner
 *
 * A live row has no committed snapshot, so nothing here authorises a run. The door it can
 * honestly offer is the pool's own page, which is where the research continues.
 */
import { Icon } from "../../components/Icon.js";
import { LivePoolLogos } from "./LivePoolLogos.js";
import { poolHref } from "./card-links.js";
import { formatUsdCompact } from "../../../../core/format/usd.js";
import type { VolumeShare } from "./page-shares.js";

/** How many cards the band draws. The sheet draws three, and a fourth would wrap. */
const CARDS = 3;

export function ShareCards({ shares }: { readonly shares: readonly VolumeShare[] }) {
  const top = shares.slice(0, CARDS);
  if (top.length === 0) return null;

  return (
    <ul className="share-cards">
      {top.map((entry) => (
        <li key={entry.record.poolAddress}>
          <ShareCard entry={entry} />
        </li>
      ))}
    </ul>
  );
}

/**
 * One pool: its discs, its name, its volume and its liquidity.
 *
 * The share of the page's own volume is printed rather than a percentage change, because a share
 * is a fact about these rows and a change would be a fact about a series nobody recorded.
 *
 * ## Why the discs sit above the name and not beside it
 *
 * The sheet draws the pair on its own line, the name under it. That is also the only layout that
 * fits: the tile is the third of the narrow half of the page's split — 156px at 1440 — and a 47px
 * disc pair plus a 12px gap leaves 73px for a name that needs 118px. Beside the discs every name
 * in the ranking truncated ("JitoSOL / U…"), which made the three tiles indistinguishable from
 * each other in exactly the column a reader compares them by.
 */
function ShareCard({ entry }: { readonly entry: VolumeShare }) {
  const { record } = entry;
  const name = record.name.present ? record.name.value : record.poolAddress;

  return (
    <a className="share-card" href={poolHref(record.poolAddress)} title={record.poolAddress}>
      <span className="share-card__discs">
        <LivePoolLogos record={record} />
      </span>
      <span className="share-card__name">{name}</span>
      <span className="share-card__figure num">{formatUsdCompact(entry.usd)}</span>
      <span className="share-card__label">24h volume</span>
      <span className="share-card__foot">
        <Liquidity record={record} />
        <Icon name="chart" />
      </span>
    </a>
  );
}

/**
 * The pool's liquidity, or the sentence for why there is none.
 *
 * `formatUsdCompact` and not `formatUsd`: this is a card footer beside a compacted volume, and
 * the two figures have to be readable as the same kind of number. The exact figure is one click
 * away on the pool's own page, which is where a reader comparing cents would go anyway.
 */
function Liquidity({ record }: { readonly record: VolumeShare["record"] }) {
  const field = record.liquidityUsd;
  if (!field.present) {
    return <span className="share-card__absent">Liquidity not reported</span>;
  }

  const usd = Number(field.value);
  if (!Number.isFinite(usd)) {
    return <span className="share-card__absent">Liquidity not a number</span>;
  }

  return <span className="share-card__liquidity num">{formatUsdCompact(usd)} liquidity</span>;
}
