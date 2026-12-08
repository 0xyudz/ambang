/**
 * Pool Identity Section — network, address, pair, DEX, and mechanism.
 */
import type { DiscoverRow } from "../discover/discover-rows.js";

export function PassportIdentitySection({
  catalogue,
  poolAddress,
  dex,
  pair,
}: {
  readonly catalogue: DiscoverRow | null;
  readonly poolAddress: string;
  readonly dex: string;
  readonly pair: string;
}) {
  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Pool Identity</h2>

      <dl className="passport-fields">
        <dt className="passport-fields__term">Network</dt>
        <dd className="passport-fields__value">Solana</dd>

        <dt className="passport-fields__term">Pool Address</dt>
        <dd className="passport-fields__value passport-fields__value--code">
          {poolAddress}
        </dd>

        <dt className="passport-fields__term">Trading Pair</dt>
        <dd className="passport-fields__value">{pair}</dd>

        <dt className="passport-fields__term">Venue / DEX</dt>
        <dd className="passport-fields__value">{dex}</dd>

        {catalogue ? (
          <>
            <dt className="passport-fields__term">Mechanism</dt>
            <dd className="passport-fields__value">
              {catalogue.mechanism.state === "determined"
                ? catalogue.mechanism.value
                : "Unknown"}
            </dd>

            <dt className="passport-fields__term">Catalogue Status</dt>
            <dd className="passport-fields__value">
              <span className="ui-status ui-status--present">Committed</span>
            </dd>
          </>
        ) : (
          <>
            <dt className="passport-fields__term">Catalogue Status</dt>
            <dd className="passport-fields__value">
              <span className="ui-status ui-status--absent">Live only</span>
            </dd>
          </>
        )}
      </dl>

      <p className="passport-section__hint">
        {catalogue
          ? "This pool is recorded in the committed catalogue and has been analyzed."
          : "This pool exists in live market data but is not in the committed catalogue. Its mechanism and history may not be fully known."}
      </p>
    </section>
  );
}
