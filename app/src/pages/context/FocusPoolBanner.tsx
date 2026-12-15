/**
 * The line every section landing page prints about the pool it would open.
 *
 * ## Why the capability is repeated on three pages
 *
 * Planner and Intelligence both lead into screens that refuse an unauthorised pool, and
 * a reader who learns that only after clicking has been wasted a click. The component is
 * shared so the three pages cannot describe the same state three ways - the failure mode
 * a copy-paste would produce, and the one a reader would notice last.
 *
 * ## Why the state is a chip and a sentence
 *
 * `Research only` alone reads as a judgement about the pool. The detail line says it is
 * a gap in Ambang's evidence, which is the claim the product is allowed to make. Both
 * come from `state/capability.ts`, and the chip comes from `CapabilityStatus`, so the
 * wording and the tone have one home each.
 *
 * ## Why the states are four small functions
 *
 * Loading, empty, error and ready are four different claims, and each has its own
 * component below. The alternative is one render with three early returns, which is what
 * pushed this past the function-size budget and made the ready case - the only one with
 * content - the hardest part to find.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { CopyableAddress } from "../discover/CopyableAddress.js";
import { Loading } from "../../components/Loading.js";
import { RuleLine } from "../../components/RuleLine.js";
import { capabilityDetail } from "../../state/capability.js";
import { dexLabel, mechanismWord } from "../discover/card-links.js";
import type { FocusPool } from "./useFocusPool.js";

export function FocusPoolBanner({ focus }: { readonly focus: FocusPool }) {
  if (focus.status === "loading") return <Loading>Reading the newest committed snapshot.</Loading>;
  if (focus.status === "empty") return <Empty />;
  if (focus.status === "error") return <Failed message={focus.message} />;

  return <Ready focus={focus} />;
}

function Empty() {
  return (
    <p className="ui-empty">
      No snapshot is committed for that pool. Pick one on <a href="#/discover">Discover</a>,
      or run <code>npm run snapshot</code> to record it.
    </p>
  );
}

function Failed({ message }: { readonly message: string }) {
  return (
    <p className="ui-empty ui-empty--error" role="alert">
      Could not read the catalogue: {message}
    </p>
  );
}

/**
 * The pool, what it is, what data is behind it, and what Ambang may do with it.
 *
 * ## Why the identity is four facts and an address
 *
 * A reader deciding whether to spend a minute on the configurator needs to know they are
 * on the pool they meant. The pair name alone does not establish that: three of this
 * repository's six pools quote SOL/USDC. So the card states the pair, the venue it is
 * traded on, the mechanism the snapshot records, and the address that identifies the
 * pool to the snapshot, the registry and the receipt alike.
 *
 * ## Why the freshness line is separate from the capability
 *
 * "How old is this file" and "may it be simulated" are different questions with different
 * answers here: the data is present and recent, and the authorization is still absent.
 * Merging them into one chip is how a reader concludes the prices are stale. So the data
 * line is stated as data — the day, the number of candles behind it, and when it was
 * fetched — and the capability is stated below it in its own words.
 */
function Ready({ focus }: { readonly focus: Extract<FocusPool, { status: "ready" }> }) {
  const { entry, snapshot, capability } = focus;

  return (
    <div className="focus-pool">
      <div className="focus-pool__identity">
        <p className="focus-pool__name">
          <span className="focus-pool__label">Pool in context</span>
          <a href={`#/pool/${encodeURIComponent(entry.pool)}`}>{entry.name}</a>
        </p>
        <p className="focus-pool__meta">
          <span className="focus-pool__venue">{dexLabel(entry.dex)}</span>
          <span>{mechanismWord(snapshot.pool.type)}</span>
          <span className="mono">{entry.dex ?? "unknown venue"}</span>
        </p>
        <CopyableAddress value={entry.pool} what="pool address" />
      </div>

      <p className="focus-pool__data">
        <span className="focus-pool__data-label">Data</span>
        <span className="num">{entry.date}</span>
        <span className="num">{entry.candles} daily candles</span>
        <span className="num">fetched {snapshot.fetchedAt}</span>
      </p>

      <div className="focus-pool__capability">
        <CapabilityStatus state={capability.state} />
        <p className="focus-pool__detail">{capabilityDetail(capability)}</p>
        <RuleLine capability={capability} className="focus-pool__rule" />
      </div>
    </div>
  );
}
