/**
 * The head of the result screen: which pool was run, on which snapshot, and the two ways
 * back.
 *
 * ## Why the head is rendered before the run finishes
 *
 * A run takes a moment, and the reader arrives from a link that named seven numbers. If
 * the identity only appeared with the card, the reader would spend that moment looking at
 * a page that does not say which pool it is about — and if the run failed they would never
 * learn it at all. The header takes the snapshot the loader already resolved, so it can
 * state the subject in every state.
 *
 * ## Why "Adjust the position" is here
 *
 * The result is one answer to a question the reader configured. The question is the thing
 * they will want to change — a different width, a different window — and the configure step
 * is a link away with the pool already in it. Sending them back through Discover to reach
 * the form again would be a worse path to a screen this one already knows how to address.
 *
 * ## Why the wire venue id is printed rather than a friendly label
 *
 * The receipt, the snapshot file and the registry all name the venue `raydium-clmm`. A
 * reader comparing this screen against a committed file needs the string they will find
 * there. The mechanism *is* worded, because `clmm` is not the phrase a reader uses for it.
 */
import { mechanismWord, plannerHref, poolHref } from "../discover/card-links.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function ResultHeader({
  snapshot,
  date,
}: {
  /** `null` before a snapshot has been resolved, which is a state with no subject yet. */
  readonly snapshot: Snapshot | null;
  /** `YYYY-MM-DD`, the day the run's receipt names. */
  readonly date: string | null;
}) {
  return (
    <header className="ui-page-head result__head">
      <p className="result__crumb">
        <a href="#/planner">Planner</a>
        {snapshot === null ? null : (
          <>
            {" / "}
            <a href={poolHref(snapshot.pool.address)}>pool</a>
          </>
        )}
        {" / result"}
      </p>
      <h1 className="ui-page-head__title">Simulation result</h1>
      {snapshot === null || date === null ? null : (
        <Identity snapshot={snapshot} date={date} />
      )}
    </header>
  );
}

/** The subject of the run, and the two doors out of it. */
function Identity({ snapshot, date }: { readonly snapshot: Snapshot; readonly date: string }) {
  return (
    <>
      <p className="result__identity">
        <span className="result__pool">{snapshot.pool.name}</span>
        <span className="mono">{snapshot.pool.dex ?? "unknown venue"}</span>
        <span>{mechanismWord(snapshot.pool.type)}</span>
        <span className="num">snapshot {date}</span>
      </p>
      <p className="result__actions">
        <a className="ui-button ui-button--secondary" href={plannerHref(snapshot.pool.address)}>
          Adjust the position
        </a>
        <a className="ui-button ui-button--quiet" href={poolHref(snapshot.pool.address)}>
          Open the pool page
        </a>
      </p>
    </>
  );
}
