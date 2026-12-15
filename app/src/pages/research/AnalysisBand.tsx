/**
 * The design's four lower panels, at the design's own weights.
 *
 * ## Why two of them are real and two are `Unavailable`
 *
 * The design's band is Market Phases, Price Performance, Volatility Analysis, Correlation.
 *
 *   - **Price Performance** is a change and a high/low/average over the window. The candles carry
 *     all four, so the panel prints them.
 *   - **Volatility Analysis** is the standard deviation of the observed one-hour returns, with the
 *     count behind it. That is computed, so the panel prints it.
 *   - **Market Phases** classifies the window into uptrend / sideways / downtrend shares. That is a
 *     *method* — a set of phase definitions and a window length for each — and this build has none.
 *     Classifying a line by eye and calling the shares measured would be the worst kind of
 *     invention, so the slot keeps the design's shape and says so.
 *   - **Correlation** needs a second asset measured over the same buckets. The page is about one
 *     pool, and the response carries no other series, so there is nothing to correlate against.
 *
 * Both `Unavailable` panels carry a real `instead` door where one exists, so neither is a dead end.
 *
 * ## Why the grid is `auto-fit` at the design's width and not a fixed four-up
 *
 * Four panels across a 1164px column are 270px each, which is what the design draws. Below that
 * they must wrap in twos and then ones, and `auto-fit` with a 240px floor does that without a
 * breakpoint per count — the same rule the rest of the product's card grids use.
 */
import { Icon } from "../../components/Icon.js";
import { Unavailable } from "../../components/Unavailable.js";
import { FactList, HistPanel, PanelFigure } from "./HistPanel.js";
import { closeChange, signedPct } from "./hist-facts.js";
import { volatilityReading } from "./hist-copy.js";
import { formatUsdPrice } from "../../../../core/format/usd.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { CandleStats } from "./candle-observations.js";
import type { HistFact } from "./HistPanel.js";

/**
 * The design's "Market Phases" slot, and why this build cannot fill it.
 *
 * Two sentences, because `Unavailable` renders the reason at the design's own panel height: the
 * first draft was five lines and made the whole band 408px against the design's ~190px, pushing
 * the measured panels beside it to a height they do not need. The reason still names the method
 * that is missing and what would be needed to build it.
 */
const PHASES_REASON =
  "Splitting a window into uptrend, sideways and downtrend shares needs a phase definition: a " +
  "window length and a threshold for calling a move a trend. Ambang has none.";

/** The design's "Correlation" slot, and why this build cannot fill it. */
const CORRELATION_REASON =
  "A correlation needs a second series over the same buckets, and this page carries one pool's " +
  "candles. Correlating the pool with itself would always print 1.00.";

export function AnalysisBand({
  candles,
  stats,
}: {
  readonly candles: readonly Candle[];
  readonly stats: CandleStats;
}) {
  return (
    <div className="hist-analysis">
      <Unavailable title="Market phases" icon={<Icon name="pie" />} kind="no-method" reason={PHASES_REASON} />
      <PricePerformancePanel candles={candles} stats={stats} />
      <VolatilityPanel stats={stats} />
      <Unavailable
        title="Correlation"
        icon={<Icon name="scale" />}
        kind="no-method"
        reason={CORRELATION_REASON}
      />
    </div>
  );
}

/**
 * The change, and the highest, lowest and average close it was measured over.
 *
 * The percentage is the headline because that is the design's headline, and the three prices sit
 * under it because a percentage alone hides the scale: `+42.7%` from `$120` is a different finding
 * from `+42.7%` from `$180`.
 */
function PricePerformancePanel({
  candles,
  stats,
}: {
  readonly candles: readonly Candle[];
  readonly stats: CandleStats;
}) {
  const change = closeChange(candles);
  const facts: readonly HistFact[] = [
    { label: "High close", value: formatUsdPrice(stats.maxClose) },
    { label: "Low close", value: formatUsdPrice(stats.minClose) },
    { label: "Average close", value: formatUsdPrice(stats.avgClose) },
  ];

  return (
    <HistPanel id="performance" title="Price performance" icon={<Icon name="chart" />} tag="observed">
      <PanelFigure
        value={change === null ? null : signedPct(change.fraction, 1)}
        absent="A change needs two closes to measure between, and this window carries fewer than two."
        basis={
          change === null
            ? "No first and last close to compare."
            : `First observed close ${formatUsdPrice(change.first)}, last ${formatUsdPrice(change.last)}.`
        }
      />
      <FactList facts={facts} />
    </HistPanel>
  );
}

/**
 * The one-hour return volatility, with its basis.
 *
 * The basis names the count of returns and says the figure is not annualised, because an
 * annualised number is the design's own figure and this is not it. A reader who took `0.42%` for
 * "annualised volatility" would be reading a claim nobody made.
 */
function VolatilityPanel({ stats }: { readonly stats: CandleStats }) {
  const reading = volatilityReading(stats);

  return (
    <HistPanel id="volatility" title="Volatility" icon={<Icon name="alert" />} tag="per hour">
      <PanelFigure value={reading.value} absent={reading.basis} basis={reading.basis} />
      <FactList
        facts={[
          { label: "Returns used", value: String(stats.returnsUsed) },
          { label: "Candles observed", value: String(stats.count) },
          { label: "Missing hours", value: String(stats.missingHours) },
        ]}
      />
    </HistPanel>
  );
}
