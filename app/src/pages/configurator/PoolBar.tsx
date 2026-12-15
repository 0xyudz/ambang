/**
 * The bar under the head: which pool this form is about, and the two readings that frame it.
 *
 * ## Why the form needs a summary bar when the head already names the pool
 *
 * The head is a title and a crumb. This bar is the *subject*: the pair's discs, the venue, the
 * mechanism, and the two figures a reader needs before choosing a range — what the pool last
 * traded at, and what it last traded. Without it the numbers in the form have nothing to be
 * compared against, and the reader has to go back to Discover to remember which pool they picked.
 *
 * ## Why "last close" and not "current price"
 *
 * The design sheet says "Current Price", because its numbers come from a live feed. This screen
 * reads recorded candles — a committed file or a CoinGecko response — and the newest close in
 * either is a recorded price on a recorded candle, not a quote. Calling it "current" would be a
 * claim about the live market that neither source makes. The label names the reading, and its note
 * names the candle it belongs to.
 *
 * ## Why the status chip is the gate's own state
 *
 * `capability` is derived from the same gate the Run control reads, so the chip at the top of the
 * form and the withheld control at the bottom cannot disagree about whether this pool may be
 * simulated. A separate classification here would be a second answer to one question.
 *
 * ## Why the readings come from a subject rather than a snapshot
 *
 * A live CoinGecko series has hourly candles and no committed file. Reading `snapshot.series.day`
 * here made a snapshot a precondition of the screen; the subject carries the same two readings with
 * the words its own resolution implies, so neither path calls an hour a day.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { Icon } from "../../components/Icon.js";
import { PoolLogos } from "../../components/PoolLogos.js";
import { formatUsdCompact, formatUsdPrice } from "../../../../core/format/usd.js";
import { dexLabel, mechanismWord } from "../discover/card-links.js";
import { candleDate } from "../discover/pool-facts.js";
import { hourStamp } from "../discover/live-facts.js";
import type { Capability } from "../../state/capability.js";
import type { SizingSubject } from "./sizing-subject.js";

export function PoolBar({
  subject,
  capability,
}: {
  readonly subject: SizingSubject;
  /** The gate's classification, or `null` while the decision is still being read. */
  readonly capability: Capability | null;
}) {
  const last = subject.candles.at(-1);
  const unit = subject.words.unit;

  return (
    <section className="pool-bar" aria-label="The pool this form configures">
      <Identity subject={subject} />
      <Reading
        label="Last close"
        value={last === undefined ? null : formatUsdPrice(last[4])}
        absent={`The ${subject.words.series} holds no ${unit} candle, so there is no close to report.`}
        note={last === undefined ? null : closeNote(subject, last[0])}
      />
      <Reading
        label="Volume, last candle"
        value={last === undefined ? null : formatUsdCompact(last[5])}
        absent={
          `The ${subject.words.series} holds no ${unit} candle, so there is no traded volume ` +
          "to report."
        }
        note="traded volume on that candle, not liquidity"
      />
      <Status capability={capability} />
    </section>
  );
}

/** The clause under the last close: which candle it is, and what it is not. */
function closeNote(subject: SizingSubject, ts: number): string {
  const when = subject.interval === "hour" ? `${hourStamp(ts)} UTC` : candleDate(ts);

  return subject.words.source === "live"
    ? `the close of the ${when} candle, as CoinGecko served it`
    : `the close of ${when}, not a live quote`;
}

/** The pair, the venue and the mechanism: which pool this form is about. */
function Identity({ subject }: { readonly subject: SizingSubject }) {
  return (
    <div className="pool-bar__identity">
      <PoolLogos pool={subject.pool} />
      <div className="pool-bar__naming">
        <p className="pool-bar__name">{subject.name ?? "Pool name not published"}</p>
        <p className="pool-bar__venue">{`${dexLabel(subject.dex)} · ${mechanismWord(subject.type)}`}</p>
      </div>
    </div>
  );
}

/**
 * One measured reading, with its own absence.
 *
 * `value === null` is the only absence case, and it is spelled as a sentence rather than a dash:
 * a series with no candle is a fact about the source, and a dash would leave the reader to guess
 * whether the number was missing or zero.
 */
function Reading({
  label,
  value,
  absent,
  note,
}: {
  readonly label: string;
  readonly value: string | null;
  readonly absent: string;
  readonly note: string | null;
}) {
  return (
    <div className="pool-bar__reading">
      <p className="pool-bar__label">{label}</p>
      <p className="pool-bar__value num">
        {value === null ? <span className="pool-bar__absent">{absent}</span> : value}
      </p>
      {note === null ? null : <p className="pool-bar__note">{note}</p>}
    </div>
  );
}

/** The gate's classification, or the question while the server has not answered. */
function Status({ capability }: { readonly capability: Capability | null }) {
  return (
    <div className="pool-bar__status">
      <span className="pool-bar__status-icon" aria-hidden="true">
        <Icon name="shield" />
      </span>
      <div className="pool-bar__status-body">
        <p className="pool-bar__label">Pool status</p>
        {capability === null ? (
          <p className="pool-bar__note" role="status">
            Asking the server whether this pool may be simulated…
          </p>
        ) : (
          <CapabilityStatus state={capability.state} />
        )}
      </div>
    </div>
  );
}
