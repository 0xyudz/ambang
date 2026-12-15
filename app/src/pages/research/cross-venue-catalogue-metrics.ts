/**
 * What a committed snapshot can observe.
 *
 * ## Why four of the six metrics are absent by construction
 *
 * A snapshot records candles, the pool's metadata and a fee tier. It does not record a
 * current price, a liquidity figure, a 24h volume, or trade counts. Those absences are
 * stated with the reason that this file does not carry them — not with "unknown" and not
 * as zero — because a reader comparing two pools needs to know whether a gap is in our
 * recording or in the API.
 *
 * ## Why the fee tier travels with its source
 *
 * The API does not supply a pool fee on Solana (`docs/gates.md`, G2), so a recorded fee is
 * `dex-default` or `user`: an input, not a measurement. A reader comparing two pools needs
 * to see which they are looking at, so the source is part of the printed value rather than
 * a separate column that could be read out of step with the number.
 *
 * ## Why the fee tier declares no window
 *
 * A fee rate is a rate, not a total over a period. It has no window to agree or disagree
 * with another pool's, so it declares the dimension not applicable instead of passing a
 * null. The recorded series and the fee tier still carry different units, so they can never
 * be compared to each other by accident.
 */
import { absentMetric, overWindow, presentMetric, WINDOW_NOT_APPLICABLE } from "./cross-venue-metric-shape.js";
import type { MetricSet, ObservedMetric } from "./cross-venue-metric-shape.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

/** The series a committed snapshot recorded, as one observation about history. */
function readCatalogueHistory(row: DiscoverRow): ObservedMetric {
  if (row.snapshot === null) {
    return absentMetric("No readable snapshot, so no series was recorded.");
  }

  const daily = row.snapshot.series.day.length;
  const hourly = row.snapshot.series.hour?.length ?? 0;

  if (daily === 0) return absentMetric("The recorded snapshot has no candles.");

  return presentMetric(
    hourly > 0 ? `${daily} daily + ${hourly} hourly candles` : `${daily} daily candles`,
    "candles",
    overWindow("the recorded snapshot series"),
  );
}

/**
 * The fee tier the snapshot recorded, with the source that supplied it.
 *
 * `null` is a real answer: the snapshot recorded that no fee was known, which is why the
 * configurator asks the reader for one. It is reported as absent rather than as a default.
 */
function readCatalogueFee(row: DiscoverRow): ObservedMetric {
  if (row.snapshot === null) {
    return absentMetric("No readable snapshot, so no fee tier was recorded.");
  }

  const tier = row.snapshot.pool.feeTier;
  if (tier === null) {
    return absentMetric(
      "No fee tier was recorded for this pool. The API does not supply one on Solana.",
    );
  }

  return presentMetric(`${tier.value}% (${tier.source})`, "percent", WINDOW_NOT_APPLICABLE);
}

/**
 * What a committed snapshot can observe.
 *
 * The four market figures are absent *by construction*: this file records candles and a
 * fee tier, not a price/volume/liquidity triple.
 */
export function catalogueMetrics(row: DiscoverRow): MetricSet {
  const notRecorded = "The committed snapshot does not record this figure.";

  return {
    price: absentMetric(`${notRecorded} Read Historical Market Analysis for the series.`),
    liquidity: absentMetric(notRecorded),
    volume24h: absentMetric(notRecorded),
    tradeActivity: absentMetric(notRecorded),
    fee: readCatalogueFee(row),
    historical: readCatalogueHistory(row),
  };
}
