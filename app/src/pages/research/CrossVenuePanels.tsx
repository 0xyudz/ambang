/**
 * The parts of the Cross-Venue page: the candidate note, the pair picker, and the finished
 * comparison.
 *
 * ## Why these are their own module
 *
 * The page owns one decision — which state to render — and each of these owns what a state says.
 * Held together the page was over the architecture size limit, and that limit is a proxy for "this
 * file answers more than one question": the page's question is "which pair, and is it ready", while
 * each part's question is "what does a reader need to know here".
 *
 * ## Why the candidate note is not part of the picker
 *
 * The pool the reader arrived from is not one of the pairs on offer, and it is not a comparison
 * either. It is a fact about this visit, printed once above whatever follows, so a reader who
 * arrived from a live pool can see what happened to it whether the page is still loading, failed,
 * or has a table on it.
 *
 * ## Why the legend is no longer in this file
 *
 * It was a private function plus a five-entry table, and this file reached the architecture line
 * limit. The line is a proxy for "this file answers more than one question": these panels answer
 * "what does a reader need to know here", while the legend answers "what does this word mean" and
 * depends on nothing about the comparison in hand. It lives in `ComparisonLegend.tsx`.
 */
import { CrossVenueTable } from "./CrossVenueTable.js";
import { ComparisonLegend } from "./ComparisonLegend.js";
import type {
  CrossVenueComparison,
  LiveCandidate,
  PairOption,
  TokenPair,
} from "./useCrossVenueIntelligence.js";

/**
 * What happened to the pool the reader arrived from.
 *
 * Four outcomes and four sentences: no candidate at all, a read still in flight, a record that
 * cannot join a comparison, and a record that has joined one. The middle two are kept apart
 * because "still reading" is not a problem — a page that worded it as one would flash a warning
 * on every visit from a live pool.
 *
 * The last case names what a live column does *not* carry. A reader who saw an empty Mechanism
 * cell with no explanation would read it as a defect in the pool rather than a property of the
 * source.
 *
 * ## Why the address is inline and abbreviated here
 *
 * It was rendered in `.research-table__pool-address`, which is `display: block` because it is
 * built for a table cell where the address sits under the pool name. Inside a sentence that
 * broke the paragraph into three fragments — measured on the live page as
 * "This comparison includes" / "<44-character address>" / ", read live." — and the full base58
 * address has no break opportunity, so it also pushed the line wider than the column on a
 * phone. `ShortAddress` is an inline span that abbreviates the way the pool cards do; the full
 * value is on the pool's own page and in the table below.
 */
export function CandidateNote({
  candidate,
  problem,
}: {
  readonly candidate: LiveCandidate | null;
  readonly problem: string | null;
}) {
  if (candidate === null) return null;

  if (candidate.record === null && problem === null) {
    return (
      <p className="ui-hint">
        Reading live market data for <ShortAddress value={candidate.pool} /> so it can join a
        comparison…
      </p>
    );
  }

  if (problem !== null) {
    return (
      <p className="ui-hint ui-hint--warning">
        <ShortAddress value={candidate.pool} /> cannot join a comparison yet: {problem}
      </p>
    );
  }

  return (
    <p className="ui-hint">
      This comparison includes <ShortAddress value={candidate.pool} />, read live. It is not in
      the committed catalogue, so its column carries market figures and no recorded mechanism,
      fee tier or series.
    </p>
  );
}

/**
 * A pool address inside running prose.
 *
 * Inline, monospaced, and abbreviated to the first eight and last four characters — the same
 * form the pool cards and `CopyableAddress` use. The `<abbr>` carries the full value as its
 * tooltip so a reader who hovers can still read it, but the sentence stays a sentence.
 */
function ShortAddress({ value }: { readonly value: string }) {
  const short = value.length <= 14 ? value : `${value.slice(0, 8)}…${value.slice(-4)}`;

  return (
    <abbr className="research-address" title={value}>
      {short}
    </abbr>
  );
}

/** The pairs on offer, as buttons that start a comparison. */
export function PairSelector({
  pairs,
  onSelect,
}: {
  readonly pairs: readonly PairOption[];
  readonly onSelect: (pair: TokenPair) => void;
}) {
  if (pairs.length === 0) {
    return (
      <section className="research-step">
        <h2 className="ui-section-head__title">Choose a token pair</h2>
        <p className="ui-empty">
          No multi-token pools were found. Cross-venue comparison requires pools that record both
          sides of their pair.
        </p>
      </section>
    );
  }

  return (
    <section className="research-step">
      <h2 className="ui-section-head__title">Choose a token pair</h2>
      <div className="research-pair-selector">
        <p className="ui-hint">
          {pairs.length} token pair{pairs.length === 1 ? "" : "s"} available. Choose one to see
          every pool that matches it.
        </p>
        <PairGrid pairs={pairs} onSelect={onSelect} />
      </div>
    </section>
  );
}

/** One button per pair. */
function PairGrid({
  pairs,
  onSelect,
}: {
  readonly pairs: readonly PairOption[];
  readonly onSelect: (pair: TokenPair) => void;
}) {
  return (
    <div className="research-pair-grid">
      {pairs.map((pair) => (
        <button
          key={`${pair.base}/${pair.quote}`}
          className="research-pair-card"
          type="button"
          onClick={() => onSelect({ base: pair.base, quote: pair.quote })}
        >
          <span className="research-pair-card__title">
            {pair.base} / {pair.quote}
          </span>
          <span className="research-pair-card__count">
            {pair.count} pool{pair.count === 1 ? "" : "s"}
          </span>
        </button>
      ))}
    </div>
  );
}

/** A finished comparison: the identity note, the table, and what the verdicts mean. */
export function ComparisonView({ comparison }: { readonly comparison: CrossVenueComparison }) {
  const { sides, rows, base, quote, identity } = comparison;

  return (
    <section className="research-step">
      <h2 className="ui-section-head__title">
        {base}/{quote}: {sides.length} pool{sides.length === 1 ? "" : "s"}
      </h2>
      <div className="research-comparison-view">
        <p className={`ui-hint ${identity.verified ? "" : "ui-hint--warning"}`}>
          <strong>
            {identity.verified ? "Token identity verified." : "Token identity unverified."}
          </strong>{" "}
          {identity.reason}
        </p>

        <CrossVenueTable sides={sides} rows={rows} />
        <ComparisonLegend />
      </div>
    </section>
  );
}


