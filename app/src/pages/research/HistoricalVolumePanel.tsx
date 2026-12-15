/**
 * Historical Volume display — observed trading volume from OHLCV candles.
 *
 * Volume comes from the same candles as price; totals and averages are labelled as derived.
 * Trade *counts* live in the trades panel, not here, because the bridge returns candles and
 * trades as separate windows of different lengths.
 *
 * ## Why the total states how many candles it summed
 *
 * A total over 12 candles and the same total over 47 are different findings, and the figure
 * alone cannot tell them apart. The basis is printed beside the total rather than left to the
 * reader to count the table rows — this panel is read on its own, above a table that may be
 * scrolled away from.
 *
 * ## Why a gap is never a zero-volume candle
 *
 * An hour with no observation is missing from the series entirely, so it contributes nothing
 * to the total. That is the honest arithmetic: summing only the hours that were observed.
 * Printing a zero-volume row would add an hour of silence to the record that the source never
 * claimed, and a reader comparing two pools would then be comparing different amounts of
 * evidence as though they were the same.
 */
import { useMemo } from "react";
import type { Candle } from "../../../../core/types/candle.js";
import { candleStats } from "./candle-observations.js";
import type { CandleStats } from "./candle-observations.js";

/** The volume figures, all derived from the candles that were present. */
type VolumeStats = {
  readonly total: number;
  readonly average: number;
  readonly max: number;
  readonly min: number;
  readonly count: number;
  readonly missingHours: number;
};

/** Sum and summarise the volumes of the candles that are present. */
function volumeStats(candles: readonly Candle[], stats: CandleStats): VolumeStats {
  const volumes = candles.map((candle) => candle[5]);
  const total = volumes.reduce((sum, volume) => sum + volume, 0);

  return {
    total,
    average: total / volumes.length,
    max: Math.max(...volumes),
    min: Math.min(...volumes),
    count: volumes.length,
    missingHours: stats.missingHours,
  };
}

/** A USD amount, grouped, no cents: candle volumes are large and cents are noise. */
function usd(value: number): string {
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

export function HistoricalVolumePanel({
  ohlcv,
  reason,
}: {
  readonly ohlcv: readonly Candle[] | null;
  readonly reason: string | null;
}) {
  const stats = useMemo(() => {
    if (ohlcv === null || ohlcv.length === 0) return null;
    const candles = candleStats(ohlcv);
    return candles === null ? null : volumeStats(ohlcv, candles);
  }, [ohlcv]);

  if (!ohlcv || ohlcv.length === 0 || stats === null) {
    return (
      <section className="research-panel">
        <h2 className="research-panel__title">Volume</h2>
        <p className="ui-hint">{reason ?? "No volume data was returned for this range."}</p>
      </section>
    );
  }

  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Volume</h2>
      <VolumeFigures stats={stats} />
      <GapNote missingHours={stats.missingHours} />
    </section>
  );
}

/** The four figures, each labelled observed or derived. */
function VolumeFigures({ stats }: { readonly stats: VolumeStats }) {
  return (
    <div className="research-stats">
      <div className="research-stat">
        <span className="research-stat__label">Total volume (derived)</span>
        <span className="research-stat__value">
          {usd(stats.total)}{" "}
          <span className="research-stat__basis">
            summed over {stats.count} observed candle{stats.count === 1 ? "" : "s"}
          </span>
        </span>
      </div>
      <Figure label="Avg per candle (derived)" value={usd(stats.average)} />
      <Figure label="Max candle (observed)" value={usd(stats.max)} />
      <Figure label="Min candle (observed)" value={usd(stats.min)} />
    </div>
  );
}

/** One derived or observed volume figure. */
function Figure({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="research-stat">
      <span className="research-stat__label">{label}</span>
      <span className="research-stat__value">{value}</span>
    </div>
  );
}

/**
 * What the missing hours did to these totals.
 *
 * A total over a window with gaps is a total over less evidence than the window suggests, so
 * the panel says so rather than leaving the reader to notice the discrepancy. The last
 * sentence is the one that matters: a missing hour is not a quiet hour.
 */
function GapNote({ missingHours }: { readonly missingHours: number }) {
  if (missingHours === 0) return null;

  const plural = missingHours === 1 ? "" : "s";
  const verb = missingHours === 1 ? "it contributes" : "they contribute";

  return (
    <p className="ui-hint ui-hint--muted">
      {missingHours} hour{plural} in this range carried no candle, so {verb} nothing to these
      totals. A missing hour is not a zero-volume hour.
    </p>
  );
}
