/**
 * The head of the configure step: which pool, which venue, which source, and the way back.
 *
 * ## Why the wire venue id is printed rather than a friendly label
 *
 * `data/index.json`, the pool's own page and the registry all name the venue
 * `raydium-clmm`, so a reader who compares this screen against a committed file needs the
 * string they will find there. A prettified "Raydium CLMM" would be nicer to read and
 * impossible to match against the file the run is recorded from. The mechanism *is*
 * worded, because `clmm` is not the phrase a reader uses for it.
 *
 * ## Why the way back to the pool is in the head
 *
 * Discover hands this screen a pool, and a reader may want that pool's own page before
 * committing to a range. A crumb in the head means the answer is one click away from
 * anywhere on the form, rather than after a scroll past four inputs.
 *
 * ## Why the date is the loader's, not `fetchedAt.slice(0, 10)`
 *
 * The loader resolves the day in UTC. `fetchedAt` is stored with a `Z` today, but an
 * offset such as `+07:00` would make the two disagree and the run link would then name a
 * day whose file does not exist. The date passed in is the one the link carries.
 *
 * ## Why the source chip is a parameter
 *
 * The committed path prints `snapshot 2026-12-02`; a live reading has no date and no file, and
 * printing an empty `snapshot ` would read as a snapshot of nothing. The chip states which source
 * the numbers came from, so a reader never has to infer it from the venue name.
 */
import { CopyableAddress } from "../discover/CopyableAddress.js";
import { ScreenHead } from "../../components/ScreenHead.js";
import { ViewToggle } from "../../components/ViewToggle.js";
import { ORIGIN_LABEL } from "../../../../core/market/origin.js";
import { mechanismWord, poolHref } from "../discover/card-links.js";
import type { ViewMode } from "../../components/ViewToggle.js";
import type { SizingSubject } from "./sizing-subject.js";

/** What the two views differ in, for this screen. */
export const CONFIGURE_VIEW_HINT =
  "Basic shows the bounds, the window and where each number came from. Advanced adds the " +
  "full sentence behind each source.";

export function ConfigureHeader({
  subject,
  mode,
  onChange,
}: {
  readonly subject: SizingSubject;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  const name = subject.name ?? "This pool";

  return (
    <div className="configurator__header">
      <ScreenHead
        trail={[
          { label: "Discover", href: "#/discover" },
          // The pool's own name, not the word "Pool": a generic segment between two named
          // ones reads as a section heading rather than as a link to one specific pool.
          { label: name, href: poolHref(subject.pool) },
          { label: "Planner", href: "#/planner" },
        ]}
        title="Size the position"
        lede={ledeFor(subject)}
        controls={<ViewToggle mode={mode} onChange={onChange} label="How much detail to show" />}
      />
      <Identity subject={subject} />
      <p className="ui-hint">{CONFIGURE_VIEW_HINT}</p>
    </div>
  );
}

/**
 * The sentence under the title, which differs because the two runs do.
 *
 * The committed sentence promises a receipted run or a refusal. On a live reading there is a
 * third answer — an estimate with no receipt — and a head that promised only the first two
 * would contradict the control at the bottom of the form.
 */
function ledeFor(subject: SizingSubject): string {
  if (subject.origin.kind === "committed") {
    return "Choose a range, a size and a window. Nothing is simulated until you run it, and the run is refused unless this pool is authorised.";
  }
  return "Choose a range, a size and a window. The bounds and observations come from a live CoinGecko reading; the live estimate issues no receipt.";
}

/**
 * The subject of the form: the pair, the venue, the mechanism, the source — and the address.
 *
 * ## Why the address is here now
 *
 * The head named the pool by its *pair* ("SOL / USDC"), which is not unique: two pools on
 * the same venue can quote the same pair at different fee tiers, and on this repository
 * three of the six pools are SOL/USDC. The address is the identifier the snapshot, the
 * registry and the receipt all use, so it belongs on the screen that is about to record a
 * receipt against it — truncated for reading and copyable in full.
 */
function Identity({ subject }: { readonly subject: SizingSubject }) {
  return (
    <div className="configurator__identity-block">
      <p className="configurator__identity">
        <span className="configurator__pool">{subject.name ?? "Pool name not published"}</span>
        <span className="mono">{subject.dex ?? "unknown venue"}</span>
        <span>{mechanismWord(subject.type)}</span>
        <span className="num">{sourceChip(subject)}</span>
      </p>
      <CopyableAddress value={subject.pool} what="pool address" />
    </div>
  );
}

/**
 * Which source the numbers came from, in the one phrase the chip has room for.
 *
 * The committed path keeps `snapshot 2026-12-02` — the sentence a reader can match against
 * `data/snapshots/<pool>/<date>.json`. A live reading names its origin instead: there is no file
 * to name, and an invented date would be a claim the response does not support.
 */
function sourceChip(subject: SizingSubject): string {
  if (subject.origin.kind === "committed") return `snapshot ${subject.origin.date}`;

  return `live reading · ${ORIGIN_LABEL[subject.origin.dataOrigin].toLowerCase()}`;
}
