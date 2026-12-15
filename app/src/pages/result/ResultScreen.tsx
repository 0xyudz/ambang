import { ResultBody } from "./ResultBody.js";
import { ResultHeader } from "./ResultHeader.js";
import { ResultUnavailable } from "./ResultNotice.js";
import { plannerHref, poolHref } from "../discover/card-links.js";
import { Loading as LoadingLine } from "../../components/Loading.js";
import { positionParams } from "../position/position-params.js";
import type { ReactNode } from "react";
import type { SnapshotLoad } from "../position/useSnapshotLookup.js";
import type { SimulationRequest } from "./result-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import type { SnapshotRef } from "../position/catalogue-lookup.js";

/**
 * The result page's states, as a pure function of what the link said and what
 * loaded.
 *
 * ## Why this is separate from the page
 *
 * `useRunSimulation` is a hook, so the page cannot call it after a conditional
 * return, and a component that both loads and renders cannot be rendered in a test
 * without a network stub. Splitting the render out means the claim that needs
 * pinning — "a bare `#/result` renders a card, not an error about a link the user
 * never wrote" — is reachable as a value.
 *
 * ## Why a bare `#/result` is a legitimate entry
 *
 * The nav links to `#/result` with nothing after it. This page used to answer "This
 * link does not name a pool and a snapshot date" — a sentence about a link nobody
 * wrote, on a screen reached by clicking a menu item — while `#/stability` and
 * `#/rolling` rendered real numbers from the same click. `parsePositionQuery`
 * distinguishes "names no position" from "names something unusable", and only the
 * second is a refusal.
 *
 * ## Why the run is given the file that was loaded
 *
 * A bare route names no date, so the loader resolves one. The receipt records
 * `pool` and `date` as locators, and a locator that disagreed with the file actually
 * read would make the receipt point at a snapshot the run never used.
 *
 * ## Why every state shares one frame
 *
 * `Screen` renders the head and then the state's body. Before Phase 2 the refusal and
 * the loading state each carried their own `<h1>`, so a reader who arrived from a
 * hand-edited link never learned which pool the link had named, and the two branches
 * could drift in wording. One frame means the subject is stated before the outcome, in
 * every state, and the outcome is the only thing that varies.
 */
export function ResultScreen({
  parsed,
  load,
}: {
  readonly parsed:
    | { readonly ok: true; readonly request: SimulationRequest | null }
    | { readonly ok: false; readonly reason: string };
  readonly load: SnapshotLoad;
}) {
  if (!parsed.ok) {
    return <Screen snapshot={null} date={null} body={<Blocked message={parsed.reason} />} />;
  }
  if (load.status === "loading") return <Screen snapshot={null} date={null} body={<Loading />} />;
  if (load.status === "error") {
    return <Screen snapshot={null} date={null} body={<Blocked message={load.message} />} />;
  }

  const params = positionParams(load.snapshot, parsed.request);
  if (params === null) return <NoFeeTier snapshot={load.snapshot} date={load.ref.date} />;

  return (
    <Screen
      snapshot={load.snapshot}
      date={load.ref.date}
      body={
        <ResultBody request={{ ...load.ref, params }} />
      }
    />
  );
}

/** The page frame: the head, then whatever the state's body is. */
function Screen({
  snapshot,
  date,
  body,
}: {
  readonly snapshot: Snapshot | null;
  readonly date: string | null;
  readonly body: ReactNode;
}) {
  return (
    <section className="result">
      <ResultHeader snapshot={snapshot} date={date} />
      {body}
    </section>
  );
}

/**
 * A venue with no recorded and no typical fee tier.
 *
 * This is a fact about the pool's record rather than about the link, so the head still
 * names the pool and the body says what is missing and where to supply it. It is not
 * rendered as a `Blocked`: nothing is wrong with the address, and the reader is one click
 * from the form that can fix it.
 */
function NoFeeTier({ snapshot, date }: { readonly snapshot: Snapshot; readonly date: string }) {
  return (
    <Screen
      snapshot={snapshot}
      date={date}
      body={
        <ResultUnavailable
          title="This pool has no known fee tier"
          message={
            "The snapshot records no fee tier for this venue and this build has no typical tier " +
            "for it, so there is no honest fee to charge the position."
          }
          note={
            "Nothing was simulated and no receipt was minted. A run with an invented fee would " +
            "answer a different question from the one the pool actually asks."
          }
          ways={[
            { href: plannerHref(snapshot.pool.address), label: "Size the position" },
            { href: poolHref(snapshot.pool.address), label: "Open the pool page" },
          ]}
        />
      }
    />
  );
}

function Loading() {
  return <LoadingLine>Reading the snapshot for this link.</LoadingLine>;
}

/**
 * A dead end that is about the link or the file, not about the pool.
 *
 * The sentence is the caller's because each one names a different fact — an unusable query key,
 * an absent snapshot — and the note states the shared consequence: nothing ran.
 */
function Blocked({ message }: { readonly message: string }) {
  return (
    <ResultUnavailable
      title="The snapshot could not be read"
      message={message}
      note={
        "Nothing was simulated and no receipt was minted. A run is issued against a snapshot " +
        "whose hash it records, so there is nothing to run until that file can be read."
      }
      ways={[
        { href: "#/discover", label: "Pick a pool" },
        { href: "#/planner", label: "Size a position" },
      ]}
    />
  );
}

/** Re-exported so a caller does not have to name the ref type twice. */
export type { SnapshotRef };
