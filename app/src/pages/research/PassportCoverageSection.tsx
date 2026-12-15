/**
 * Pool Coverage Section — available scans, freshness, and data gaps.
 *
 * ## Why every row states something, even when the answer is "not recorded"
 *
 * The completeness row used to render a `<dd>` that was present in the markup and empty
 * on screen whenever there was no market record. Measured on a committed pool at 360px:
 * one `<dd>` whose term said "Completeness" and whose value said nothing. In a coverage
 * panel that is the single most dangerous blank in the product, because every neighbouring
 * row has a value and the empty one reads as "nothing to report" — which is the opposite
 * of what it means. It now prints the sentence.
 *
 * ## Why "not recorded" and "not applicable" are different words
 *
 * For a committed pool, a scan that was not recorded is a gap in Ambang's evidence: the
 * question is live and unanswered. For a live-only pool, the scan was never applicable —
 * there is no committed record for it to be part of. Rendering both as "Not recorded"
 * would tell a reader that someone looked for a scan on a pool the catalogue has never
 * held. So the row's hint names which case it is, and the chip stays the same dashed
 * `absent` tone because neither is a failure.
 *
 * ## Why the market-data branch is a function and not a nested ternary
 *
 * Three outcomes (present, failed, never attempted) each need a different sentence, and
 * as a nested ternary chain they were unreadable and lint-flagged. As a function that
 * returns one element per case, the three are visibly three.
 */
import type { MarketPoolRecord } from "../../state/market-client.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export function PassportCoverageSection({
  catalogue,
  market,
  marketError,
}: {
  readonly catalogue: DiscoverRow | null;
  readonly market: MarketPoolRecord | null;
  readonly marketError: string | null;
}) {
  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Data Coverage</h2>

      <dl className="passport-fields">
        <ScanRow
          term="Exit Scan"
          recorded={catalogue?.coverage.exit ?? false}
          catalogue={catalogue}
        />
        <ScanRow
          term="Basis Scan"
          recorded={catalogue?.coverage.basis ?? false}
          catalogue={catalogue}
        />

        <dt className="passport-fields__term">Market Data</dt>
        <dd className="passport-fields__value">
          <MarketDataValue market={market} marketError={marketError} />
        </dd>

        <dt className="passport-fields__term">Completeness</dt>
        <dd className="passport-fields__value">
          <CompletenessValue market={market} />
        </dd>
      </dl>

      <p className="passport-section__hint">
        Exit and basis scans are recorded once and do not update. Market data is current
        but may be incomplete — the market data source returns incomplete results without
        indicating how many total results exist.
      </p>
    </section>
  );
}

/**
 * One recorded scan, as a chip plus the sentence that says what its absence means.
 *
 * The absence is worded differently for a committed pool (a live question with no
 * evidence) and a live-only pool (a question the catalogue never asked).
 */
function ScanRow({
  term,
  recorded,
  catalogue,
}: {
  readonly term: string;
  readonly recorded: boolean;
  readonly catalogue: DiscoverRow | null;
}) {
  return (
    <>
      <dt className="passport-fields__term">{term}</dt>
      <dd className="passport-fields__value">
        {recorded ? (
          <span className="ui-status ui-status--present">Recorded</span>
        ) : (
          <>
            <span className="ui-status ui-status--absent">Not recorded</span>
            <p className="passport-fields__note">
              {catalogue === null
                ? "This pool is not in the committed catalogue, so no scan of it has ever been part of the record. That is a fact about this deployment, not a finding about the pool."
                : "The question this scan answers is still open for this pool. That is a gap in the recorded evidence, not a finding about the pool."}
            </p>
          </>
        )}
      </dd>
    </>
  );
}

/** The market-data state: present, failed, or never attempted. */
function MarketDataValue({
  market,
  marketError,
}: {
  readonly market: MarketPoolRecord | null;
  readonly marketError: string | null;
}) {
  if (market !== null) return <MarketPresent market={market} />;
  if (marketError !== null) return <MarketFailed reason={marketError} />;
  return (
    <span className="ui-status ui-status--absent">Not attempted</span>
  );
}

/** A readable market record, with its freshness stated beside it. */
function MarketPresent({ market }: { readonly market: MarketPoolRecord }) {
  return (
    <>
      <span className="ui-status ui-status--present">Available</span>
      <div className="passport-freshness">
        <p>
          <strong>Freshness:</strong> {market.freshness.status}
          {market.freshness.ageMs !== null
            ? ` (${Math.round(market.freshness.ageMs / 1000 / 60)} minutes old)`
            : ""}
        </p>
        {market.freshness.reason ? (
          <p>
            <strong>Note:</strong> {market.freshness.reason}
          </p>
        ) : null}
      </div>
    </>
  );
}

/** A bridge call that failed: a fact about this deployment, not about the pool. */
function MarketFailed({ reason }: { readonly reason: string }) {
  return (
    <>
      <span className="ui-status ui-status--absent">Could not be read</span>
      <p className="passport-error">{reason}</p>
      <p className="passport-fields__note">
        This is a failure to read the market source, not a finding about the pool. Nothing
        below should be read as evidence that this pool has no market.
      </p>
    </>
  );
}

/** The completeness verdict, or the sentence saying why there is none. */
function CompletenessValue({ market }: { readonly market: MarketPoolRecord | null }) {
  if (market === null) {
    return (
      <p className="passport-fields__note">
        Not reported — completeness is a verdict the market source attaches to a result it
        returned, and no result was returned here.
      </p>
    );
  }

  return (
    <div className="passport-completeness">
      <p>
        <strong>Status:</strong> {market.completeness.status}
      </p>
      {market.completeness.reason ? (
        <p>
          <strong>Reason:</strong> {market.completeness.reason}
        </p>
      ) : null}
      <p>
        <strong>Pages fetched:</strong> {market.completeness.pages}
      </p>
    </div>
  );
}
