/**
 * Every committed day for one pool, or the reason the list could not be read.
 *
 * ## Why the days are the last section
 *
 * A reader arrives asking two questions in order: can Ambang run this pool, and what has
 * been recorded about it. The capability and the coverage panels answer the first; the
 * day list is the receipt for the second. Putting it first would make the page open on a
 * list of dates that mean nothing until the capability above them has been read.
 *
 * ## Why each day prints its own hash
 *
 * A snapshot file is the evidence a receipt points at. Printing the truncated canonical
 * hash beside the date is what lets a reader confirm the day a run named is the day this
 * page lists, without opening a file.
 */
import { Loading } from "../../components/Loading.js";
import { truncateMiddle } from "./CopyableAddress.js";
import { recordedDates } from "./discover-rows.js";
import type { usePoolHistory } from "./usePoolHistory.js";

export function PoolDays({ history }: { readonly history: ReturnType<typeof usePoolHistory> }) {
  if (history.status === "loading") return <Loading>Reading recorded days…</Loading>;
  if (history.status === "error") return <Failed message={history.message} />;

  const dates = recordedDates(history.entries, history.pool);
  if (dates.length === 0) return <NoDays />;

  return <DayList dates={dates} />;
}

/**
 * A pool with no committed day, as a card rather than a bare sentence.
 *
 * ## Why the empty state is a card
 *
 * It was `<p className="ui-empty">`, which rendered as one line of centred grey text where
 * every other pool's page has a bordered card at that point. Two consequences: the page lost
 * the section it is supposed to end with, so a reader scrolling for "what has been recorded"
 * found nothing and could not tell the section had been reached; and the sentence carried no
 * heading, so the outline (capability → coverage → days) simply stopped one item early.
 *
 * ## Why it says what a snapshot is rather than only that there is none
 *
 * "No committed day for this pool" is true and it is not actionable. The reason a pool has no
 * day is structural — a day is a file this repository recorded, and a pool discovered live has
 * none — so the card names that, which is also the answer to "then what am I looking at". The
 * live page is the one that does have figures, and it is the page this pool would have got had
 * the catalogue not named it.
 */
function NoDays() {
  return (
    <section className="ui-card pool-detail__days" aria-labelledby="recorded-days-heading">
      <header className="ui-section-head">
        <h2 className="ui-section-head__title" id="recorded-days-heading">
          Recorded days
        </h2>
        <span className="ui-tag">None</span>
      </header>
      <p className="ui-empty">
        No committed day for this pool. A day is a snapshot file this repository recorded, so a
        pool the catalogue lists without one has no history here to re-run.
      </p>
    </section>
  );
}

function Failed({ message }: { readonly message: string }) {
  return (
    <p className="ui-empty ui-empty--error" role="alert">
      Could not read the catalogue: {message}
    </p>
  );
}

function DayList({ dates }: { readonly dates: ReturnType<typeof recordedDates> }) {
  const noun = dates.length === 1 ? "snapshot" : "snapshots";

  return (
    <section className="ui-card pool-detail__days" aria-labelledby="recorded-days-heading">
      <header className="ui-section-head">
        <h2 className="ui-section-head__title" id="recorded-days-heading">
          Recorded days
        </h2>
        <span className="ui-tag">
          {dates.length} {noun}
        </span>
      </header>
      <p className="ui-hint">
        Each day is a separate snapshot file. A run names one of them, and the receipt
        records which.
      </p>
      <ul className="pool-detail__day-list">
        {dates.map((entry) => (
          <li key={`${entry.pool}/${entry.date}`} className="pool-detail__day">
            <p className="pool-detail__day-head">
              <span className="pool-detail__day-date">{entry.date}</span>
              <span className="pool-detail__day-depth">{entry.candles} days of history</span>
            </p>
            <p className="pool-detail__day-hash" title={entry.canonicalHash}>
              {truncateMiddle(entry.canonicalHash, 12, 6)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
