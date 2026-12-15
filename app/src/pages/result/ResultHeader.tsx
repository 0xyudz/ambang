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
 *
 * ## Why the address is printed under the identity row
 *
 * The pair name is not an identifier: three of this repository's six pools quote SOL/USDC.
 * A receipt is issued against a pool *address*, so the screen that shows one has to name
 * the address it was issued against — truncated for reading, copyable in full, and the
 * same value the snapshot and the registry use.
 */
import { CopyableAddress } from "../discover/CopyableAddress.js";
import { ScreenHead } from "../../components/ScreenHead.js";
import { mechanismWord, plannerHref, poolHref } from "../discover/card-links.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import type { Crumb } from "../../components/ScreenHead.js";

/**
 * The trail, which cannot include the pool until a snapshot has been resolved.
 *
 * The pool crumb is a link to the pool's own page, and before the loader answers there is no
 * address to link to. A crumb pointing at `#/pool/null` would be a link to a page that does
 * not exist, so the trail is built from what is known and the pool segment appears when it is.
 *
 * The label is the pool's own name, not the word "Pool". Every other crumb in the product
 * names the thing it points at — `Discover`, `Intelligence`, `USDT / USDC` — and a generic
 * "Pool" between two named segments read as a section heading rather than as a link to one
 * specific pool. The pair name is what the pool's own page titles itself with.
 */
function trailOf(snapshot: Snapshot | null): readonly Crumb[] {
  const planner: Crumb = { label: "Planner", href: "#/planner" };
  if (snapshot === null) return [planner];

  return [planner, { label: snapshot.pool.name, href: poolHref(snapshot.pool.address) }];
}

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
    <div className="result__head">
      <ScreenHead
        trail={trailOf(snapshot)}
        title="Simulation result"
        lede="One path through this pool's recorded history, at the range and window you configured. The receipt names every input, so the arithmetic can be checked against the file it came from."
      />
      {snapshot === null || date === null ? null : (
        <Identity snapshot={snapshot} date={date} />
      )}
    </div>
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
      <CopyableAddress value={snapshot.pool.address} what="pool address" />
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
