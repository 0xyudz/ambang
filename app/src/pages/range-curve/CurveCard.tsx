/**
 * The curve card: the headline, the chart, the slider and the footnotes.
 *
 * ## Why the sweep happens here and not in the page
 *
 * The page's job is to turn load states into screens. This component is only
 * mounted once the snapshot is in hand, so it can run the sweep in a `useMemo` with
 * no null checks and no second render path. Two sweeps of 99 widths take about 60 ms
 * on the committed snapshots, which is fast enough that a worker would be more
 * machinery than the problem needs — and a worker would make the numbers arrive
 * after the first paint, which is the animation the brief forbids in a different
 * costume.
 *
 * ## Why the width state starts at the link's width
 *
 * A link from the result page names the width that was run, so the marker starts
 * where the user's position actually is. Starting at the minimum would make the
 * slider look like it had ignored the link.
 *
 * ## Why the two sweeps share one y-domain
 *
 * `curveChart` computes a single domain over both curves, so the vertical gap
 * between them — the cost of trading, which is the finding — is drawn to scale. Two
 * independent domains would each fill the plot and the gap would be meaningless.
 */
import { useMemo, useState } from "react";

import { CurveChartView, widthBounds } from "./CurveChartView.js";
import { CurveHeadline } from "./CurveHeadline.js";
import { WidthSlider } from "./WidthSlider.js";
import { CURVE_DISCLOSURE, skippedSentence } from "./curve-disclosure.js";
import { curveReadout, netAtWidth } from "./curve-readout.js";
import { curveChart } from "./curve-series.js";
import { sweepCurves } from "./sweep-curves.js";
import type { CurveSweeps } from "./sweep-curves.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

export function CurveCard({
  pool,
  candles,
  params,
  config,
}: {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: AmbangConfig;
}) {
  const [widthPct, setWidthPct] = useState(params.widthPct);
  const sweeps = useMemo(
    () => sweepCurves({ pool, candles, params, config }),
    [pool, candles, params, config],
  );

  return (
    <section className="curve">
      <CurveHeadline finding={sweeps.finding} />
      <SliderAndChart
        sweeps={sweeps}
        widthPct={widthPct}
        onChange={setWidthPct}
        view={{ config, poolName: pool.name, lookbackDays: params.lookbackDays }}
      />
      <CurveFootnotes sweeps={sweeps} maxWidthPct={config.curve.maxWidthPct} />
    </section>
  );
}

/** The parts of the page's context the slider and the chart both need. */
type CurveView = {
  readonly config: AmbangConfig;
  readonly poolName: string;
  readonly lookbackDays: number;
};

/**
 * The interactive middle of the page: slider, chart, readout.
 *
 * Split out because it needs the slider's state and the sweep's points at once, and
 * folding it into `CurveCard` would make one function own the sweep, the state, the
 * three child components and the footnotes.
 */
function SliderAndChart({
  sweeps,
  widthPct,
  onChange,
  view,
}: {
  readonly sweeps: CurveSweeps;
  readonly widthPct: number;
  readonly onChange: (widthPct: number) => void;
  readonly view: CurveView;
}) {
  const { config } = view;

  return (
    <>
      <WidthSlider
        widthPct={widthPct}
        bounds={widthBounds(sweeps.withoutCosts.points, {
          min: config.curve.minWidthPct,
          max: config.curve.maxWidthPct,
        })}
        stepPct={config.curve.stepPct}
        onChange={onChange}
        withoutCosts={netAtWidth(sweeps.withoutCosts.points, widthPct)}
        withCosts={netAtWidth(sweeps.withCosts.points, widthPct)}
      />
      <CurveChartView
        chart={curveChart(sweeps)}
        widthPct={widthPct}
        poolName={view.poolName}
        lookbackDays={view.lookbackDays}
        readout={readoutFor(sweeps)}
      />
    </>
  );
}

/** The chart's readout callback, built once from the two point lists. */
function readoutFor(sweeps: CurveSweeps): (index: number) => string {
  return (index) =>
    curveReadout({
      index,
      withoutCosts: sweeps.withoutCosts.points,
      withCosts: sweeps.withCosts.points,
    });
}

/**
 * The two paragraphs that keep the chart from being read as advice: how many widths
 * were skipped and why, then the model's own limit.
 */
function CurveFootnotes({
  sweeps,
  maxWidthPct,
}: {
  readonly sweeps: CurveSweeps;
  readonly maxWidthPct: number;
}) {
  const skipped = sweeps.withoutCosts.skipped + sweeps.withCosts.skipped;

  return (
    <>
      <p className="curve__skipped">{skippedSentence(skipped, maxWidthPct)}</p>
      <p className="curve__disclosure">{CURVE_DISCLOSURE}</p>
    </>
  );
}
