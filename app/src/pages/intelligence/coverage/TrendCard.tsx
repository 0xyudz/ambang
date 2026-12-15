/**
 * "Coverage Trend": the mockup's line chart, filled with the one series this build can draw.
 *
 * ## Why the slot is drawn when the mockup's own chart cannot be
 *
 * The mockup plots a coverage *score* per day against a target band, and the score is a claim
 * about how much of the world Ambang sees. This build has no such number and no target policy, so
 * a line in that shape would be a fabricated metric. But the committed file does hold a real
 * hour-by-hour record, and the hours it does not carry are countable — so the slot keeps the
 * design's size and the design's question ("is coverage steady?") and answers it about one
 * recording instead of about the market.
 *
 * ## Why the refusal lives in the caption and not in a second paragraph
 *
 * There were two paragraphs under the plot — a summary of the counts and a caveat about the
 * missing target band — and the caption inside the figure already printed the counts, because it
 * is the figure's accessible name. Three paragraphs saying the same thing made this card 464px
 * against the design's 264. The caption now carries both: what is plotted, and that the design's
 * target band is not drawn because Ambang has no coverage target. One visible sentence, read by a
 * screen reader as the figure's name.
 */
import { AreaChart } from "../../../components/charts/AreaChart.js";
import { Icon } from "../../../components/Icon.js";
import type { CoverageTrend } from "./coverage-trend.js";

export function TrendCard({ trend }: { readonly trend: CoverageTrend }) {
  return (
    <section className="ui-card cov-card" aria-labelledby="cov-trend-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="cov-trend-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          Coverage Trend
        </h2>
        <span className="ui-tag">one file · per UTC day</span>
      </div>

      <div className="cov-trend__chart">
        <AreaChart {...trend.chart} />
      </div>
    </section>
  );
}
