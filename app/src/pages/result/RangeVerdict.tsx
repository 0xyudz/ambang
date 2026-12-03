/**
 * The verdict line: what the range was, and what it did.
 *
 * ## The subject is the range, never the token
 *
 * `Ambang ±10% → In range` is a claim about a position a user configured. The
 * verdict vocabulary comes from `core/verdict/health-band.ts` and never says Buy,
 * Watch or Avoid, because those are claims about an asset and this product cannot
 * make them: it has never seen the asset, only a window of closes and the range
 * drawn over them.
 *
 * ## Why the bounds and the centring note live here
 *
 * A range is two prices, and the reader will check them against something. The
 * card used to print them twice — small under the verdict and again as the large
 * line beneath — which reads as two different figures until the reader compares
 * them digit by digit. They belong to the verdict, so they are rendered once, by
 * the component that makes the claim about them.
 *
 * The note is not decoration: these bounds are centred on the **entry** price, and
 * on the committed Raydium snapshot the spot price sits 30% below it. Without the
 * sentence, bounds that are correct look broken.
 *
 * ## Why the risks are generated and not templated
 *
 * `risksFrom` returns them ordered by severity, and the ordering is a judgement
 * about the simulation output rather than the order a template happened to list.
 * An empty list is a claim — `No risk detected in this window.` — and nothing is
 * added to balance it. A manufactured positive line would be a prediction, and
 * nothing here measured the future.
 */
import { riskSentence, risksFrom } from "../../../../core/verdict/risks.js";
import { HEALTH_BAND_VERDICT } from "../../../../core/verdict/health-band.js";
import { rangeAssumption } from "../../../../core/format/summary-lines.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsd } from "../../../../core/format/usd.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";

export function RangeVerdict({
  output,
  params,
}: {
  readonly output: SimulateOutput;
  readonly params: SimParams;
}) {
  const risks = risksFrom(output.summary);

  return (
    <section className="verdict" aria-label="Range verdict">
      <p className="verdict__headline">
        <span className="verdict__range">Ambang ±{formatPctPoints(params.widthPct, 0)}</span>
        <span className="verdict__arrow" aria-hidden="true">
          →
        </span>
        <span className={`verdict__band verdict__band--${output.health.band}`}>
          {HEALTH_BAND_VERDICT[output.health.band]}
        </span>
      </p>

      <p className="verdict__bounds num">{boundsLine(output)}</p>
      <p className="verdict__range-note">{rangeNote(output, params)}</p>

      <p className={risks.length === 0 ? "verdict__risks verdict__risks--none" : "verdict__risks"}>
        {riskSentence(risks)}
      </p>
    </section>
  );
}

/** Both bounds, because a range is two prices and a reader will check them. */
function boundsLine(output: SimulateOutput): string {
  return `${formatUsd(output.bounds.lower)} \u2013 ${formatUsd(output.bounds.upper)}`;
}

/** Which price the bounds were drawn around, stated beside the bounds themselves. */
function rangeNote(output: SimulateOutput, params: SimParams): string {
  return rangeAssumption({
    entryPrice: output.entryPrice,
    spot: output.spot,
    spotVsEntryPct: output.spotVsEntryPct,
    widthPct: params.widthPct,
  });
}
