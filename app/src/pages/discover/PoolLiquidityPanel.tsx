/**
 * A pool's liquidity events, on its detail page.
 *
 * ## Why the three findings get three different renderings
 *
 * The provider tracks this series for PumpSwap and Meteora DAMM v2 only. That makes
 * "no events" ambiguous in a way it is not on most endpoints, so the three cases are
 * not variations of one panel — they are three different statements:
 *
 *   - **ok** — a list. There were events and these are they.
 *   - **none** — a covered pool whose window was empty. Nothing moved.
 *   - **not-covered** — CoinGecko does not track this venue. Nothing is known, and
 *     nothing will be until the venue changes.
 *
 * Rendering the last two as an empty list would merge "nothing happened" with "nothing
 * is known", and a reader would conclude the pool's depth has been stable when the
 * truth is that nobody looked. So each gets its own words, and `not-covered` names the
 * covered venues so the reader knows where this data does exist.
 *
 * ## Why the read is behind a button
 *
 * Every read is a metered call, and this one cannot succeed for most pools. Loading it
 * on mount would spend a call per pool page to learn that an Orca pool has no coverage.
 * The button states the cost, and the coverage case answers without a call at all.
 *
 * ## Why the failure is a panel-level note and not a page failure
 *
 * The pool's price, depth and volume are already on the page from the detail read.
 * A liquidity read that broke must not remove them — it must say the series is
 * unavailable, and stop there.
 */
import { Loading } from "../../components/Loading.js";
import { usdText } from "./live-figures.js";
import { liquidityHeadline, liquidityNote } from "./liquidity-messages.js";
import type { PoolLiquidity } from "./usePoolLiquidity.js";
import type { LiquidityEvent } from "../../../../core/types/market-data.js";
import type { LiquidityFinding } from "../../state/market-client.js";

export function PoolLiquidityPanel({
  pool,
  dexId,
  liquidity,
}: {
  readonly pool: string;
  readonly dexId: string | null;
  readonly liquidity: PoolLiquidity;
}) {
  const busy = liquidity.state.status === "loading";

  return (
    <section className="feed-panel" aria-labelledby="liquidity-panel-title">
      <header className="ui-section-head">
        <h2 className="ui-section-head__title" id="liquidity-panel-title">
          Liquidity events
        </h2>
      </header>
      <p className="ui-hint">
        Deposits into and withdrawals from this pool, with the USD value at the moment of
        each event. CoinGecko tracks this series for <strong>PumpSwap</strong> and{" "}
        <strong>Meteora DAMM v2</strong> pools on Solana only; for every other venue the
        answer is that it is not tracked, not that nothing happened.
      </p>
      <div className="feed-panel__actions">
        <button
          type="button"
          className="ui-button ui-button--secondary"
          disabled={busy}
          onClick={() => {
            liquidity.load({ poolAddress: pool, dexId });
          }}
        >
          {busy ? "Reading…" : "Read liquidity events"}
        </button>
        <span className="ui-hint ui-hint--muted">One API request.</span>
      </div>
      <LiquidityOutput liquidity={liquidity} />
    </section>
  );
}

function LiquidityOutput({ liquidity }: { readonly liquidity: PoolLiquidity }) {
  const { state } = liquidity;

  if (state.status === "idle") return null;
  if (state.status === "loading") return <Loading>Reading liquidity events…</Loading>;

  if (state.status === "failed") {
    return (
      <p className="ui-hint ui-hint--warning" role="status">
        {liquidityHeadline(state.reason)} {state.error}
      </p>
    );
  }

  return <Finding finding={state.payload.finding} dexId={state.payload.dexId} />;
}

function Finding({
  finding,
  dexId,
}: {
  readonly finding: LiquidityFinding;
  readonly dexId: string | null;
}) {
  if (finding.status === "not-covered") {
    return (
      <div className="ui-empty" role="status">
        <p>Liquidity events are not tracked for this venue.</p>
        <p className="ui-hint ui-hint--muted">{finding.reason}</p>
      </div>
    );
  }

  if (finding.status === "none") {
    return (
      <div className="ui-empty" role="status">
        <p>No liquidity events in this window.</p>
        <p className="ui-hint ui-hint--muted">{finding.reason}</p>
      </div>
    );
  }

  if (!finding.events.present) {
    return <p className="ui-hint ui-hint--muted">{finding.events.reason}</p>;
  }

  return (
    <>
      <p className="feed-panel__scope">{liquidityNote(finding, dexId)}</p>
      <ul className="liquidity-events">
        {finding.events.value.map((event, index) => (
          <li key={`${event.txHash.present ? event.txHash.value : "row"}-${String(index)}`}>
            <LiquidityRow event={event} />
          </li>
        ))}
      </ul>
    </>
  );
}

function LiquidityRow({ event }: { readonly event: LiquidityEvent }) {
  const amount = usdText(event.volumeInUsd, "an unreported value");
  const direction = event.kind === "add" ? "Added" : "Removed";

  return (
    <span className="liquidity-events__row">
      <span className={event.kind === "add" ? "liquidity-events__add" : "liquidity-events__remove"}>
        {direction}
      </span>{" "}
      <span className="mono">{amount}</span>{" "}
      <span className="ui-hint ui-hint--muted">{event.blockTimestamp}</span>
    </span>
  );
}
