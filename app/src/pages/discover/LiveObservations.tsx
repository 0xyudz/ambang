/**
 * The live page's closing panel: what a live reading supports, and what it does not.
 *
 * ## Why this is not `PoolObservations`
 *
 * That panel takes a `DiscoverRow` and a `PoolHistory` and prints "what the record is
 * missing" over the committed file's builders. A live page has neither: its readings come
 * from `MarketPoolRecord`, and its capability is the `research-only` constructor rather
 * than a classification. Feeding a live record through it would mean inventing a row.
 *
 * What *is* shared is the shape and the claim. Two halves, because they are two different
 * statements and conflating them is the mistake this product exists to avoid:
 *
 *   - **What Ambang may do** — the capability, its reason, and the sentence that says what
 *     the limitation means. This is about Ambang, not about the pool.
 *   - **What the response is missing** — every reading the page asks for that the live
 *     response did not supply, collected from the same builders the fact cards above use,
 *     so the two cannot disagree.
 *
 * ## Why the gaps are listed rather than counted
 *
 * "3 gaps" would be a score of the response's completeness, and there is no method behind
 * such a score: the facts are not weighted, and one missing fee tier is not comparable to
 * one missing hourly candle. The list names each one so a reader can decide what matters.
 *
 * ## Why the live wording is load-bearing
 *
 * "in the committed file" would be false here and would tell the reader this page is
 * reading evidence. Every sentence below names the live response as its subject.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { Icon } from "../../components/Icon.js";
import { capabilityDetail } from "../../state/capability.js";
import { liveCapability } from "./LivePoolCard.js";
import { liveAbsentFacts } from "./live-facts.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export function LiveObservations({ record }: { readonly record: MarketPoolRecord }) {
  return (
    <section className="ui-card pool-obs" aria-labelledby="pool-obs-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="pool-obs-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="info" />
          </span>
          What this reading supports
        </h2>
        <a
          className="pool-obs__door"
          href={`#/research-passport/${encodeURIComponent(record.poolAddress)}`}
        >
          Full risk passport
        </a>
      </div>

      <div className="ui-split ui-split--even">
        <CapabilityNote />
        <GapsNote record={record} />
      </div>
    </section>
  );
}

/** The capability classification, in the design's left-hand observation slot. */
function CapabilityNote() {
  const capability = liveCapability();

  return (
    <div className="pool-obs__item">
      <div className="pool-obs__head">
        <span className="pool-obs__icon" aria-hidden="true">
          <Icon name="shield" />
        </span>
        <h3 className="pool-obs__title">What Ambang can do</h3>
        <CapabilityStatus state={capability.state} />
      </div>
      <p className="pool-obs__body">{capabilityDetail(capability)}</p>
      <p className="pool-obs__body">{capability.reason}</p>
      {/*
        This sentence used to be the live record card's footer. The card is gone — the page now
        carries the committed page's composition — but the claim it made is the page's whole
        security boundary, so it moves here beside the capability that implies it. A reader who
        scrolls to "what Ambang can do" is exactly the reader who needs it.
      */}
      <p className="pool-obs__body">
        No simulation link and no receipt: market data cannot authorise a run.
      </p>
    </div>
  );
}

/**
 * Every reading the page asked for and the live response did not supply.
 *
 * The reasons come from `liveAbsentFacts`, which reads the same three builders the fact
 * cards above render — so this panel cannot claim a figure is missing that a card above is
 * printing, or the reverse.
 */
function GapsNote({ record }: { readonly record: MarketPoolRecord }) {
  const gaps = liveAbsentFacts(record);

  return (
    <div className="pool-obs__item">
      <div className="pool-obs__head">
        <span className="pool-obs__icon" aria-hidden="true">
          <Icon name="alert" />
        </span>
        <h3 className="pool-obs__title">What the response is missing</h3>
        <span className="ui-tag">{`${String(gaps.length)} of the page's readings`}</span>
      </div>

      {gaps.length === 0 ? (
        <p className="pool-obs__body">
          Every reading this page asks for was present in the live response: identity, the
          market metrics and the response&apos;s own extent. That is a statement about one
          CoinGecko reply, not about the pool&apos;s safety or its future.
        </p>
      ) : (
        <ul className="pool-obs__gaps">
          {gaps.map((gap) => (
            <li key={gap.label} className="pool-obs__gap">
              <span className="pool-obs__gap-label">{gap.label}</span>
              <span className="pool-obs__gap-reason">{gap.absent ?? "Not reported."}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
