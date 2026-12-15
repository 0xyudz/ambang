/**
 * The four readings the design puts across the top of a pool's page, for a live record.
 *
 * ## Why these four are the committed page's four
 *
 * A reader who opens a live pool and then a committed one should see the same row asking the
 * same four questions — how much is reserved, how much traded, what the tier is, which
 * mechanism this is. Only the answers come from a different source. So the labels and the
 * scope sentences stay as close to `snapshotKpis` as the data allows, and the two differences
 * are stated rather than hidden:
 *
 *   - **Volume** is the API's own 24-hour figure, not "the last recorded candle" — a live
 *     response has no candle-derived total, and the 24h field is the one it does carry.
 *   - **Mechanism** is absent with a reason. A live reading is a market record, not a
 *     classification, so there is nothing to print and no snapshot to fall back on.
 *
 * ## Why the fee tier never falls back to a venue default
 *
 * `prefillFeeTier` supplies a venue-typical tier on the snapshot path, where the tier is a
 * modelling assumption the engine needs. Here it would present Ambang's assumption as a
 * CoinGecko fact on the one card a reader checks against the API. The absence carries the
 * API's own reason instead — "pool_fee_percentage was null or omitted" — so the card says
 * exactly what happened.
 */
import { Icon } from "../../components/Icon.js";
import { liveFeeFigure, priceFigure, usdFigure } from "./live-figures.js";
import { readingOf } from "./live-facts.js";
import type { Kpi } from "../../components/Kpi.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** The four cards, in the committed page's order and with its icons. */
export function liveKpis(record: MarketPoolRecord): readonly Kpi[] {
  return [
    {
      icon: <Icon name="droplet" />,
      label: "Reserve",
      ...readingOf(usdFigure(record.liquidityUsd, "liquidity")),
      note: "One reserve figure for the whole pool, as the API reported it. Reserve is not depth at a price.",
    },
    {
      icon: <Icon name="chart" />,
      label: "24h volume",
      ...readingOf(usdFigure(record.volumeUsd24h, "volume")),
      note: "Traded volume over 24 hours, as CoinGecko reports it. Not liquidity.",
    },
    {
      icon: <Icon name="percent" />,
      label: "Fee tier",
      ...readingOf(liveFeeFigure(record.poolFeePercentage)),
      note: "What the API reported for this pool. No venue default is substituted for a missing tier.",
    },
    {
      icon: <Icon name="grid" />,
      label: "Mechanism",
      value: null,
      absent: "A live market reading carries no mechanism classification.",
      note: "What a committed snapshot would record. Whether a run is authorized is a separate decision.",
    },
  ];
}

/** The base token's price, for the head that has no card of its own. */
export function livePriceText(record: MarketPoolRecord): string | null {
  return readingOf(priceFigure(record.priceUsd)).value;
}
