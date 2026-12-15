/**
 * The sheet's "Select Pool" bar: which pool this workspace is about, what it last traded at, and
 * the one action the page exists to offer.
 *
 * ## Why the pool is a bar and not a card
 *
 * The design puts the subject in a single wide row — discs, pair, venue, a verification chip, the
 * current price, and `Start Planning` on the right edge — and the row is a *choice* rather than a
 * reading. A reader arrives knowing they want to plan something; the bar tells them what they are
 * planning on and gives them the door, in one horizontal movement.
 *
 * ## Why the price is the last recorded close and not a live quote
 *
 * Every number on this page comes from a committed file. `lastMove` reports the move between the
 * newest two recorded closes and names the candle it ends on, because a snapshot captured on one
 * day can hold a candle from another — so "current price" here is "the last price this file
 * recorded", stated with its day. Calling it live would be a claim no file supports.
 *
 * ## Why the address is in the bar
 *
 * Three of this repository's six pools quote SOL/USDC, so the pair name is not an identifier. A
 * reader who cannot tell them apart is choosing between three different fee tiers without knowing
 * it, and the address is what the receipt is issued against.
 */
import { CopyableAddress } from "../discover/CopyableAddress.js";
import { Loading } from "../../components/Loading.js";
import { PoolLogos } from "../../components/PoolLogos.js";
import { dexLabel, mechanismWord, plannerHref } from "../discover/card-links.js";
import { lastMove } from "./plan-preview.js";
import type { FocusPool } from "../context/useFocusPool.js";

export function PlannerSelectBar({ focus }: { readonly focus: FocusPool }) {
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

function Ready({ focus }: { readonly focus: Extract<FocusPool, { status: "ready" }> }) {
  const { entry, snapshot } = focus;
  const move = lastMove(snapshot);

  return (
    <section className="ui-card planner-pick" aria-labelledby="planner-pick-heading">
      <div className="planner-pick__identity">
        <p className="planner-pick__eyebrow">Select pool</p>
        <div className="planner-pick__pair">
          <PoolLogos pool={entry.pool} />
          <div className="planner-pick__naming">
            <p className="planner-pick__name" id="planner-pick-heading">
              {entry.name}
            </p>
            <p className="planner-pick__venue">
              {`${dexLabel(entry.dex)} · ${mechanismWord(snapshot.pool.type)}`}
            </p>
            <CopyableAddress value={entry.pool} what="pool address" />
          </div>
        </div>
      </div>

      <div className="planner-pick__price">
        <p className="planner-pick__label">
          {move.day === null ? "Last recorded close" : `Last recorded close · ${move.day}`}
        </p>
        <PriceReading move={move} />
      </div>

      <a className="ui-button ui-button--forest planner-pick__cta" href={plannerHref(entry.pool)}>
        Start planning
      </a>
    </section>
  );
}

/**
 * The price and the move since the prior close, or the sentence saying why neither is printed.
 *
 * Extracted so `Ready` stays inside the function-length limit. The absent branch is not an error:
 * a snapshot whose daily series holds one candle has a close but no prior close, and the sentence
 * names which of the two is missing rather than printing a zero change.
 */
function PriceReading({ move }: { readonly move: ReturnType<typeof lastMove> }) {
  if (move.close === null) return <p className="planner-pick__absent">{move.absent}</p>;

  return (
    <>
      <p className="planner-pick__value num">{move.close}</p>
      <p className="planner-pick__change num">
        {move.change === null ? move.absent : `${move.change} since the prior close`}
      </p>
    </>
  );
}
