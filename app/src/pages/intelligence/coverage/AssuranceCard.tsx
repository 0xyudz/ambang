/**
 * The design's closing promo card, filled with the one thing this page can promise: the file.
 *
 * ## Why this is not a marketing card
 *
 * The design's bottom-right panel says "Ambang maintains high data standards with multiple sources
 * and continuous validation", and offers "View Data Details". None of that is checkable: there is
 * one provider, there is no continuous validation, and a "details" button would lead back to the
 * page the reader is already on.
 *
 * What is checkable is the file. Every snapshot is committed to `data/snapshots/` with a canonical
 * hash over its own contents, and `npm run verify` re-reads it and compares. So the slot keeps the
 * design's shape — a green-tinted panel with a heading, a sentence and a way in — and carries the
 * two facts that make the rest of the page auditable: which file this is, and what it hashes to.
 *
 * ## Why the hash is printed in full
 *
 * A truncated hash cannot be compared with the one `npm run verify` prints. It wraps, which is why
 * the row gives it the full width and `overflow-wrap: anywhere`; the alternative — the first eight
 * characters plus an ellipsis — would be a fingerprint a reader cannot check.
 */
import { Icon } from "../../../components/Icon.js";
import { poolHref } from "../../discover/card-links.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

export function AssuranceCard({
  snapshot,
  date,
}: {
  readonly snapshot: Snapshot;
  /** The committed day this page is reading, which may be older than the pool's newest. */
  readonly date: string;
}) {
  return (
    <section className="ui-card cov-assurance" aria-labelledby="cov-assurance-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="cov-assurance-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="shield" />
          </span>
          Check it yourself
        </h2>
      </div>

      <p className="cov-assurance__lede">
        Every figure here comes from one committed file, and the file carries a hash over its own
        contents. Re-read it and compare rather than take this on trust.
      </p>

      <HashFacts snapshot={snapshot} date={date} />

      <p className="cov-assurance__actions">
        <a className="ui-button ui-button--secondary" href={poolHref(snapshot.pool.address)}>
          Open the pool
        </a>
      </p>
    </section>
  );
}

/**
 * Which file this is, and what it hashes to.
 *
 * The hash is printed in full rather than truncated: a short fingerprint cannot be compared with
 * the one `npm run verify` prints, and comparing it is the only thing this card asks the reader to
 * do. It wraps rather than scrolling, because a horizontal scroll inside a footnote card is a
 * gesture nobody makes.
 */
function HashFacts({ snapshot, date }: { readonly snapshot: Snapshot; readonly date: string }) {
  return (
    <dl className="cov-assurance__facts">
      <div className="cov-assurance__row">
        <dt className="cov-assurance__label">Snapshot</dt>
        <dd className="cov-assurance__value num">{date}</dd>
      </div>
      <div className="cov-assurance__row">
        <dt className="cov-assurance__label">Canonical hash</dt>
        <dd className="cov-assurance__value cov-assurance__value--hash num">
          {snapshot.canonicalHash}
        </dd>
      </div>
    </dl>
  );
}
