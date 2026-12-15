/**
 * A token's cross-pool series, on a pool's detail page.
 *
 * ## Why this panel exists at all, next to the pool's own record
 *
 * The record above it answers "what is this pool worth now". This answers a different question:
 * "what did this asset do across every venue". The two are not interchangeable, and the panel
 * states the difference before the first figure rather than in a footnote:
 *
 *   - The **candles** come from whichever pool CoinGecko judged the token's most liquid, and the
 *     response does not name it. `seriesPool` is therefore `null` with a reason, and this panel
 *     prints that reason rather than the pool the reader arrived from.
 *   - The **tape** is aggregated across every pool and *is* attributable: each row carries its own
 *     `pool_address` and `pool_dex`. So the tape gets a venue count and per-row venue labels, and
 *     the candles get an explicit "not this pool's series" note.
 *
 * ## Why the read is behind a button
 *
 * It costs up to ten candle pages plus three tape pages of metered calls. A reader who only
 * wanted the pool's price should not pay for it, and a panel that loaded on mount would make every
 * pool page cost that.
 *
 * ## Why the source line never says "quoted in X"
 *
 * Measured: SOL's token series reported `quote: MONERO` while its closes were USD, because
 * `meta.quote` is the *source pool's* quote asset. Printing it as the unit would label a USD
 * series an XMR series. The panel prints it as context and says so in the same sentence.
 *
 * ## Why the rendering lives in `TokenSeriesDetail.tsx`
 *
 * The action and the settled payload are different questions: the button and its cost are about
 * the request, the detail is about the answer. Split, a test can drive the detail without a hook
 * and neither file carries both.
 */
import { Loading } from "../../components/Loading.js";
import { TokenSeriesDetail } from "./TokenSeriesDetail.js";
import { tokenSeriesHeadline } from "./token-series-messages.js";
import type { PoolToken } from "./token-of-pool.js";
import type { TokenSeries } from "./useTokenSeries.js";

/** The default window and timeframe a read asks for, stated once. */
const DEFAULT_DAYS = 30;
const DEFAULT_TIMEFRAME = "day" as const;

export function TokenSeriesPanel({
  token,
  series,
}: {
  /** The pool's base token, or `null` when the record did not report one. */
  readonly token: PoolToken | null;
  readonly series: TokenSeries;
}) {
  const label = token?.symbol ?? "this token";

  return (
    <section className="feed-panel" aria-labelledby="token-series-panel-title">
      <header className="ui-section-head">
        <h2 className="ui-section-head__title" id="token-series-panel-title">
          Token series across all pools
        </h2>
      </header>
      <p className="ui-hint">
        The candles below are <strong>{label}&rsquo;s</strong> own series, not this pool&rsquo;s:
        CoinGecko draws them from whichever pool it considers the token&rsquo;s most liquid and
        does not report which one. The trade tape beside them is aggregated across every pool that
        trades the token, and each row names its venue.
      </p>
      <Body token={token} label={label} series={series} />
    </section>
  );
}

/**
 * The action, or the sentence explaining why there is no action.
 *
 * A record whose base token could not be read leaves nothing to ask about, and a disabled button
 * with no reason would look like a broken control rather than a stated gap.
 */
function Body({
  token,
  label,
  series,
}: {
  readonly token: PoolToken | null;
  readonly label: string;
  readonly series: TokenSeries;
}) {
  if (token === null) {
    return (
      <p className="ui-hint ui-hint--muted">
        This pool&rsquo;s base token was not reported, so there is no token to read a series for.
      </p>
    );
  }

  return (
    <>
      <ReadAction tokenAddress={token.tokenAddress} label={label} series={series} />
      <Output series={series} />
    </>
  );
}

function ReadAction({
  tokenAddress,
  label,
  series,
}: {
  readonly tokenAddress: string;
  readonly label: string;
  readonly series: TokenSeries;
}) {
  const busy = series.state.status === "loading";

  return (
    <div className="feed-panel__actions">
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={busy}
        onClick={() => {
          series.load({ tokenAddress, timeframe: DEFAULT_TIMEFRAME, days: DEFAULT_DAYS });
        }}
      >
        {busy ? "Reading…" : `Read ${label} series`}
      </button>
      <span className="ui-hint ui-hint--muted">Up to thirteen API requests.</span>
    </div>
  );
}

function Output({ series }: { readonly series: TokenSeries }) {
  const { state } = series;

  if (state.status === "idle") return null;
  if (state.status === "loading") return <Loading>Reading the token&rsquo;s series…</Loading>;

  if (state.status === "failed") {
    return (
      <p className="ui-hint ui-hint--warning" role="status">
        {tokenSeriesHeadline(state.reason)} {state.error}
      </p>
    );
  }

  return <TokenSeriesDetail payload={state.payload} />;
}
