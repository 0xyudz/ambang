/**
 * The Size screen for a pool the committed catalogue does not hold, read live.
 *
 * ## Why this is a screen and not a branch inside `ConfiguratorScreen`
 *
 * `ConfiguratorScreen` is a pure function of a `SnapshotLoad`, and its three states are the three
 * answers a file can give: loading, ready, unreadable. A live read has different states and
 * different words — the address is read from CoinGecko, the failure is a fact about the market
 * service, and there is no snapshot date anywhere. Folding the two into one component would make
 * every branch ask which source it was in.
 *
 * ## Why the failure keeps the address
 *
 * A reader who pasted a pool address and met "could not read" needs to know which address failed
 * and that the failure is about the service rather than about the pool. Both are stated, and the
 * way back to Discover is offered, because a failed live read is not a dead end.
 *
 * ## Why the loading state names the source
 *
 * "Loading the snapshot…" would be false here — there is no snapshot, and saying so would tell the
 * reader their committed file is on its way. The sentence names what is actually being read.
 */
import { ConfiguratorLoadingHead, LIVE_LEDE } from "./ConfiguratorScreen.js";
import { LiveConfiguratorForm } from "./LiveConfiguratorForm.js";
import { Loading } from "../../components/Loading.js";
import { useLiveOnlyPool } from "../research/useLiveOnlyPool.js";
import { liveFormKey } from "./form-key.js";
import type { LiveOnlyState } from "../research/useLiveOnlyPool.js";

export function LiveConfiguratorScreen({ pool }: { readonly pool: string }) {
  const live = useLiveOnlyPool(pool);

  return <LiveConfiguratorBody pool={pool} live={live} />;
}

/**
 * The same screen as a pure function of a settled read.
 *
 * Split from the hook for the reason `ConfiguratorScreen` is split from its loader: a static
 * render only ever sees the state before the request settles, so a test that rendered the hook
 * would prove the loading branch and nothing else. The three branches — reading, failed, ready —
 * are what a reader actually lands in, and each of them makes a claim the others must not.
 */
export function LiveConfiguratorBody({
  pool,
  live,
}: {
  readonly pool: string;
  readonly live: LiveOnlyState;
}) {
  if (live.status === "ready") {
    return (
      <LiveConfiguratorForm
        key={liveFormKey(pool, live.record.provenance[0]?.retrievedAt ?? null)}
        record={live.record}
      />
    );
  }

  if (live.status === "failed") return <LiveFailure pool={pool} message={live.error} />;

  return (
    <section className="configurator ui-page">
      <ConfiguratorLoadingHead lede={LIVE_LEDE} />
      <Loading>
        Reading live market data for <span className="mono">{pool}</span>…
      </Loading>
    </section>
  );
}

/**
 * A live read that produced nothing, with the address that failed.
 *
 * The second sentence is the load-bearing one: a reader who sees only "could not be read" will
 * reasonably conclude the pool does not exist, and the two facts are unrelated.
 */
function LiveFailure({ pool, message }: { readonly pool: string; readonly message: string }) {
  return (
    <section className="configurator ui-page">
      <ConfiguratorLoadingHead lede={LIVE_LEDE} />
      <p className="ui-empty ui-empty--error" role="alert">
        Live market data for <span className="mono">{pool}</span> could not be read. {message}
      </p>
      <p className="ui-hint">
        This is a fact about the market service, not about the pool: nothing here says the pool does
        not exist. <a href="#/discover">Find a pool</a> on Discover, or try again from this pool&rsquo;s
        own page.
      </p>
    </section>
  );
}
