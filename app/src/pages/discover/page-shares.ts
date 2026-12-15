/**
 * Each pool's share of the volume this page actually holds.
 *
 * ## Why this reads `Summed` instead of adding the rows up again
 *
 * `sumField` in `page-aggregates.ts` is the page's one definition of "the volume across these
 * rows", and it carries the rule that makes it honest: a pool that did not report a volume is
 * absent, not zero, so it contributes to neither the numerator nor the denominator. A second
 * loop here would be a second definition — and the visible symptom would be a distribution whose
 * shares do not add up to the total printed beside them.
 *
 * So the caller passes the `Summed` it already has, and this module only divides.
 *
 * ## Why `rankedShares` and `shareBars` are two functions
 *
 * The design sheet uses this region twice: three cards naming the biggest pools, and one chart
 * showing where the volume sits. Both are the same ranking, so the ranking is computed once and
 * projected twice — a `Bar` for the distribution, and the row itself for the cards, which need
 * the record's own logos and liquidity. Computing a second ranking for the cards would let the
 * card order and the bar order disagree about the same six pools.
 *
 * ## Why the shares are drawn at all
 *
 * The design sheet puts a trend chart in this slot. Ambang has no cross-pool series: the
 * discovery endpoint returns a pool resource, and a pool resource carries no candles. A line
 * drawn through anything here would be invented. A distribution over the rows in hand is the
 * same *shape* of information the sheet is reaching for — where the volume sits — and every
 * number in it is a field the provider actually sent.
 */
import { formatPct } from "../../../../core/format/pct.js";
import { formatUsdCompact } from "../../../../core/format/usd.js";
import type { Bar } from "../../components/Bars.js";
import type { Summed } from "./page-aggregates.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** How many rows the distribution names before it stops: the tail is not a shape. */
const TOP = 6;

/** One row's volume, and its share of the page's own total. */
export type VolumeShare = {
  readonly record: MarketPoolRecord;
  /** The provider's own `volume_usd` for this row, as a number. */
  readonly usd: number;
  /** `usd / summed.total`, so the shares of the rows in hand sum to at most 1. */
  readonly share: number;
};

/**
 * The rows that reported a volume, largest first, each as a share of `summed.total`.
 *
 * A row with an absent, unparseable or non-positive volume is dropped rather than drawn at
 * zero: a zero-length bar in a ranked list reads as "this pool traded nothing", which is a
 * measurement nobody made. The count of dropped rows is not lost — `summed.absent` already
 * reports it and the cards print it.
 */
export function rankedShares(
  records: readonly MarketPoolRecord[],
  summed: Summed,
): readonly VolumeShare[] {
  if (!Number.isFinite(summed.total) || summed.total <= 0) return [];

  return records
    .flatMap((record) => shareOf(record, summed.total))
    .sort((left, right) => right.usd - left.usd)
    .slice(0, TOP);
}

/** One row's share, or nothing when the record carries no usable volume. */
function shareOf(record: MarketPoolRecord, total: number): readonly VolumeShare[] {
  const field = record.volumeUsd24h;
  if (!field.present) return [];

  const usd = Number(field.value);
  if (!Number.isFinite(usd) || usd <= 0) return [];

  return [{ record, usd, share: usd / total }];
}

/**
 * The ranking as bars.
 *
 * The label is the pool's own name, falling back to its address when the provider sent none —
 * the same fallback the table's identity column uses, so a reader comparing the two sees the
 * same words. The tooltip carries the full identity, because two pools pairing the same tickers
 * would otherwise be two identical rows here.
 */
export function shareBars(shares: readonly VolumeShare[]): readonly Bar[] {
  return shares.map((entry) => {
    const name = entry.record.name.present ? entry.record.name.value : entry.record.poolAddress;
    const venue = entry.record.dex.present ? entry.record.dex.value : "venue not reported";

    return {
      key: entry.record.poolAddress,
      label: name,
      hint: `${name} — ${venue} — ${entry.record.poolAddress}`,
      value: `${formatUsdCompact(entry.usd)} · ${formatPct(entry.share, 1)}`,
      pct: entry.share * 100,
      emphasis: false,
    };
  });
}
