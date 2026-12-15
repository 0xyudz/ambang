/**
 * The two mockup panels Ambang has no method for, drawn at the design's size.
 *
 * ## Why these are drawn rather than omitted
 *
 * The simulation-results sheet carries a "Risk Metrics" row (max drawdown, volatility, Sharpe
 * ratio, beta, each with a sparkline) and a "Scenario Analysis" row (±5%, ±10%, ±20% ranges with
 * their P&L and a share bar). Neither is a cosmetic slot: they are the panels a reader scans to
 * decide whether the result is *risky*, and a page that silently lacked them would look like a
 * page whose position had no risk to report.
 *
 * ## What is missing, precisely
 *
 * `core/engine/` emits a **single** run over one range at one width. It does not emit:
 *
 *   - **Max drawdown** — the engine has no equity curve in the drawdown sense. `valueUsd` is the
 *     position's worth at each close measured from entry, and the score's "drawdown" component is
 *     impermanent loss scaled against a fixed -50% floor, which is a different quantity. Calling
 *     that "max drawdown" would relabel a score input as a market statistic.
 *   - **Volatility** — no annualised standard deviation of returns is computed anywhere.
 *   - **Sharpe ratio** — needs a risk-free rate the product has no source for, and a return
 *     series rather than one window's net.
 *   - **Beta** — needs a benchmark series. A snapshot holds one pool's candles and no index.
 *   - **Scenarios** — `runSimulation` takes one `widthPct`. Three widths would be three runs, and
 *     a panel that drew three bars from one run would be presenting the same number three times.
 *
 * So each panel keeps the design's heading and states which of the two kinds of gap it is: no
 * method at all, or a method whose input the provider does not publish. Both are `no-method`
 * here except beta, which is `no-field` — a benchmark exists in principle and CoinGecko does not
 * serve one for a Solana pool.
 *
 * ## Why the adjacent real measurement is linked
 *
 * A reader who wanted "how risky is this" is not sent away empty. `RangeVerdict` above states the
 * measured time outside the range and the rebalance count, and the score breakdown states the
 * impermanent loss — the three risk facts the engine does produce. The link goes to the score
 * panel, which is on this page, rather than to another screen.
 */
import { Icon } from "../../components/Icon.js";
import { Unavailable } from "../../components/Unavailable.js";

/**
 * Both absent panels, side by side, in the slot the mockup gives them.
 *
 * The pair sits between the figure table and the qualification panels: after the answer, before
 * the audit of it. It is one export so `ResultCard`'s render stays a readable list of sections
 * rather than a run of markup with its reasoning in the middle.
 */
export function AbsentPanels({ pool }: { readonly pool: string }) {
  return (
    <div className="ui-split ui-split--even">
      <RiskMetricsCard pool={pool} />
      <ScenarioCard pool={pool} />
    </div>
  );
}

export function RiskMetricsCard({ pool }: { readonly pool: string }) {
  return (
    <Unavailable
      title="Risk metrics"
      icon={<Icon name="alert" />}
      kind="no-method"
      reason={
        "Max drawdown, volatility and the Sharpe ratio are not computed anywhere in the engine. " +
        "The score's drawdown component is impermanent loss scaled against a fixed floor, which " +
        "is a different quantity — reporting it as max drawdown would rename a score input as a " +
        "market statistic. A Sharpe ratio would also need a risk-free rate this product has no " +
        "source for."
      }
      instead={{ label: "Read the pool's own record", href: `#/pool/${encodeURIComponent(pool)}` }}
    />
  );
}

export function ScenarioCard({ pool }: { readonly pool: string }) {
  return (
    <Unavailable
      title="Scenario analysis"
      icon={<Icon name="grid" />}
      kind="no-method"
      reason={
        "This run is one range at one width. A ±5% / ±10% / ±20% comparison is three runs, and " +
        "drawing three bars from a single run would present the same figure three times under " +
        "three labels. Run the position at each width to compare them — the sizing screen keeps " +
        "this pool in its link."
      }
      instead={{ label: "Size a different range", href: `#/size?pool=${encodeURIComponent(pool)}` }}
    />
  );
}
