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
import { recordedDates } from "./discover-rows.js";
import type { usePoolHistory } from "./usePoolHistory.js";

export function PoolDays({ history }: { readonly history: ReturnType<typeof usePoolHistory> }) {
  if (history.status === "loading") return <Loading>Reading recorded days…</Loading>;
  if (history.status === "error") return <Failed message={history.message} />;

  const dates = recordedDates(history.entries, history.pool);
  if (dates.length === 0) return <p className="ui-empty">No committed day for this pool.</p>;

  return <DayList dates={dates} />;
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
          <li key={`${entry.pool}/${entry.date}`}>
            <span className="num">{entry.date}</span> · {entry.candles} days of history ·{" "}
            <code>{entry.canonicalHash.slice(0, 19)}…</code>
          </li>
        ))}
      </ul>
    </section>
  );
}
