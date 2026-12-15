/**
 * The design sheet's "Market Overview": the page's volume, and where inside it the volume sits.
 *
 * ## Why this card is not a time series
 *
 * The sheet draws a line across the 24h window with an hour axis. Ambang cannot: the discovery
 * endpoint returns a pool resource, and a pool resource carries no candles (`ohlcv` is absent
 * with that reason on every record — see `live-figures.ts`). One row of the page would be one
 * point, and twenty pools over one 24h window are twenty points on one x value, not a series.
 *
 * So the slot keeps the sheet's shape — a headline figure, a ranked distribution under it, and
 * the same card proportions — and fills it with the measurement that does exist: each pool's
 * share of the total the card prints. Every bar is `volume_usd` divided by the sum of the same
 * field, so the drawing and the headline are the same arithmetic.
 *
 * ## Why the window control is absent rather than disabled
 *
 * The sheet has 1D/7D/30D/90D chips. A chip that changed nothing would be a control that lies,
 * and the discovery endpoint takes no window at all. The card instead states the window it *is*
 * — the provider's own 24h field — so a reader is not left looking for the control.
 *
 * ## Why the note names the page and not the network
 *
 * `page-aggregates.ts` already refuses the market reading for the KPI cards, and this card is the
 * one most likely to be over-read, because a distribution looks like a market structure. The note
 * says "these N pools" for the same reason the KPI notes do.
 */
import { Bars } from "../../components/Bars.js";
import { Icon } from "../../components/Icon.js";
import { shareBars } from "./page-shares.js";
import type { OverviewCard } from "./page-aggregates.js";
import type { VolumeShare } from "./page-shares.js";

export function VolumeShareCard({
  card,
  shares,
  total,
}: {
  /** The `volume` card `overviewCards` already built, so the figure has one source. */
  readonly card: OverviewCard | undefined;
  readonly shares: readonly VolumeShare[];
  /** How many rows the shares are drawn from, for the note. */
  readonly total: number;
}) {
  const bars = shareBars(shares);

  return (
    <section className="ui-card share-panel" aria-labelledby="volume-share-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="volume-share-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          Market overview
        </h2>
        <span className="ui-tag">24h window</span>
      </div>

      <Headline card={card} />

      {bars.length === 0 ? (
        <p className="ui-hint ui-hint--muted">
          No pool on this page reported a 24h volume, so there is no distribution to draw. The
          card above says how many of how many rows were missing it.
        </p>
      ) : (
        <>
          <Bars bars={bars} />
          <p className="ui-hint ui-hint--muted">
            {`Each bar is that pool's own 24h volume as a share of the ${String(total)} pools shown, ` +
              "largest first. A bar's length is a share of this page, not of Solana."}
          </p>
        </>
      )}
    </section>
  );
}

/**
 * The card's headline: the summed volume, or the reason there is no sum.
 *
 * `OverviewCard.figure` is a `Figure`, so it is either a formatted string or a `MissingValue`
 * carrying the sentence that explains it. Neither branch prints a zero for an absence, and the
 * note below is the same note the KPI card prints — one source, two placements.
 */
function Headline({ card }: { readonly card: OverviewCard | undefined }) {
  if (card === undefined) return null;

  const missing = typeof card.figure === "string" ? null : card.figure;

  return (
    <div className="share-panel__headline">
      <p className="share-panel__value num">{missing === null ? String(card.figure) : "No total"}</p>
      <p className="share-panel__label">Total volume</p>
      {card.note === null ? null : <p className="share-panel__note">{card.note}</p>}
      {missing === null ? null : <p className="share-panel__note">{missing.reason}</p>}
    </div>
  );
}
