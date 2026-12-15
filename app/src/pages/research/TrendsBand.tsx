/**
 * The design's widest band: the price line, and the findings read off it.
 *
 * ## Why the picture and the findings are one band
 *
 * The design pairs them, and the pairing is the argument: the line is the evidence and the three
 * rows beside it are what a reader takes away from it. Separating them into two full-width cards
 * would put the conclusions below a 360px drawing, where a reader who stops after the chart never
 * reaches them.
 *
 * ## Why the chart is `PriceChart` and not `AreaChart`
 *
 * `PriceChart` splits the line wherever two candles are more than one bucket apart, which is the
 * only drawing that agrees with the gap rows in the table below. `AreaChart` joins every point in
 * one path and would stroke a straight line across hours the source never reported — a price the
 * market did not print, in the largest picture on the page.
 *
 * ## Why the findings are a `<ul>` and not three cards
 *
 * They are three sentences about one measurement, not three independent readings: a card each
 * would give them the weight of the KPI row above, which they do not have. A list keeps them
 * subordinate to the picture they were read from.
 */
import { Icon } from "../../components/Icon.js";
import { PriceChart } from "./PriceChart.js";
import { findingsFor } from "./hist-findings.js";
import { priceSummary } from "./hist-copy.js";
import { volumePoints } from "./hist-facts.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { CandleStats } from "./candle-observations.js";
import type { Finding } from "./hist-findings.js";

export function TrendsBand({
  candles,
  stats,
}: {
  readonly candles: readonly Candle[];
  readonly stats: CandleStats;
}) {
  return (
    <div className="hist-band hist-band--chart ui-split ui-split--aside">
      <section className="ui-card hist-chart" aria-labelledby="hist-trends-heading">
        <div className="ui-card__head">
          <h2 className="ui-card__title" id="hist-trends-heading">
            <span className="ui-card__icon" aria-hidden="true">
              <Icon name="chart" />
            </span>
            Market trends
          </h2>
          <span className="ui-tag">close, UTC</span>
        </div>

        <PriceChart
          candles={candles}
          summary={priceSummary(stats)}
          volume={volumePoints(candles)}
        />
      </section>

      <FindingsCard findings={findingsFor(candles, stats)} />
    </div>
  );
}

/**
 * The three findings.
 *
 * The card states what it is: every row here is read from the window the chart draws, so none of
 * them is a comparison against a period this page does not hold.
 */
function FindingsCard({ findings }: { readonly findings: readonly Finding[] }) {
  return (
    <section className="ui-card hist-findings" aria-labelledby="hist-findings-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="hist-findings-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="bulb" />
          </span>
          Key findings
        </h2>
      </div>

      <ul className="hist-findings__list">
        {findings.map((finding) => (
          <li className="hist-findings__row" key={finding.key}>
            <h3 className="hist-findings__title">{finding.title}</h3>
            <p className="hist-findings__text">{finding.text}</p>
          </li>
        ))}
      </ul>

      <p className="ui-hint ui-hint--muted">
        Read from the window drawn beside this list. Nothing here compares it with a period the
        response did not carry.
      </p>
    </section>
  );
}
