/**
 * Pool Limitations Section — unresolved questions, missing evidence, unsupported mechanisms.
 *
 * ## Why the limitations are collected as data before they are rendered
 *
 * A limitation is a finding, and the list of them is the answer to "what is still unknown
 * about this pool". Building the list first means the render is a loop rather than a chain
 * of conditionals, and it means the empty case — a pool with complete coverage — can say so
 * in one sentence instead of being the implicit `else` of four branches.
 *
 * ## Why each limitation carries a kind, and why the kinds are printed
 *
 * §3.4.2 is explicit that a passport must distinguish a **finding about the pool** from
 * **descriptive metadata about the record**, because the two absences call for different
 * responses and only one of them is about the pool:
 *
 *   - a **finding** is what is still unknown about the pool's behaviour — "no exit-dependency
 *     scan has been recorded, so the token wrapping structure is unknown". The question is
 *     live and unanswered, and more evidence would answer it.
 *   - **metadata** is a fact about this deployment — "the index names a snapshot for this
 *     pool and the file could not be read". Nobody recorded it, which says nothing about
 *     the pool at all.
 *
 * Rendering both as an undifferentiated bullet list makes a missing file look like a
 * property of the pool. So each limitation states its kind, and the list is grouped so a
 * reader can see which is which before reading any of them.
 *
 * ## Why the empty case is a sentence and not the absence of a list
 *
 * A pool with complete coverage renders one sentence saying so. The alternative — an
 * empty `<ul>` under the heading — reads as a rendering failure rather than as good news.
 *
 * ## Why the capability check uses the canonical state values
 *
 * `CapabilityState` is
 * `"simulation-available" | "research-only" | "data-unavailable" | "authorization-unavailable"`.
 * The earlier checks compared against `"simulation"` and `"research"`, which TypeScript rejected
 * as having no overlap and which at runtime were always false — so the "research only"
 * limitation never appeared for a research-only pool.
 *
 * `authorization-unavailable` is deliberately not folded into the research-only limitation: it
 * is not a finding about this pool's evidence, and the sentence below names which check refused
 * it — a check that never ran here.
 */
import { stripRule } from "../../components/RuleLine.js";
import type { Capability } from "../../state/capability.js";
import type { MarketPoolRecord } from "../../state/market-client.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

/**
 * What kind of absence a limitation describes.
 *
 * `finding` is about the pool; `metadata` is about the record that was (not) written.
 * The distinction is the whole of D-14 and is printed beside every limitation.
 */
type LimitationKind = "finding" | "metadata";

type Limitation = {
  readonly kind: LimitationKind;
  readonly text: string;
};

/** The evidence gaps a committed row carries, as limitations. */
function catalogueGaps(catalogue: DiscoverRow): readonly Limitation[] {
  const gaps: Limitation[] = [];

  if (!catalogue.coverage.exit) {
    gaps.push({
      kind: "finding",
      text: "No exit-dependency scan has been recorded, so it is unknown which tokens in this pool cannot be withdrawn or which wrap other tokens.",
    });
  }

  if (!catalogue.coverage.basis) {
    gaps.push({
      kind: "finding",
      text: "No wrapper-basis scan has been recorded, so the cost of holding this position through wrapped tokens is unknown.",
    });
  }

  if (catalogue.snapshot === null) {
    gaps.push({
      kind: "metadata",
      text: "The index names a snapshot for this pool, but the file could not be read. Nothing about this pool's mechanism has been recorded.",
    });
  } else if (catalogue.snapshot.pool.type === "unknown") {
    gaps.push({
      kind: "finding",
      text: "The pool's own record does not say which mechanism it uses, so simulation cannot be authorised without manual evidence.",
    });
  }

  if (catalogue.capability.state === "research-only") {
    gaps.push({
      kind: "finding",
      // The classifier's own sentence, so a reader can see *which* check refused this pool
      // rather than only that one did.
      //
      // ## Why the reason is a second sentence and not glued to the first
      //
      // It used to be `${firstSentence} ${capability.reason}`. `refusalProse` lowercases the
      // reason's first letter *because* it is designed to follow a colon — so the rendered line
      // read "…are not available for it. no trusted signing key is configured…", a capital
      // sentence followed by a lowercase one. On the one surface whose job is to explain a pool,
      // that reads as a typo. The reason now follows its own colon, which is the position
      // `refusalProse` writes for, and the rule id stays traceable in the lead-in.
      text: researchOnlySentence(catalogue.capability),
    });
  }

  return gaps;
}

/**
 * The research-only limitation, with the classifier's reason after a colon.
 *
 * The rule id moves into the lead-in (`refused it at rule R49:`) and the reason loses its own
 * trailing ` (rule R49).` through `stripRule`, so the id is printed once rather than twice — the
 * same treatment `RuleLine` gives it. When no rule fired the reason is already a complete sentence
 * and is used as one.
 */
function researchOnlySentence(capability: Capability): string {
  const lead = "This pool is marked research only, so simulation and position planning are not available for it.";

  if (capability.rule === null) return `${lead} ${capability.reason}`;

  return `${lead} The server refused it at rule ${capability.rule}: ${stripRule(
    capability.reason,
    capability.rule,
  )}`;
}

/** The gaps a live market record carries, as limitations. */
function marketGaps(market: MarketPoolRecord | null): readonly Limitation[] {
  if (market === null) {
    return [
      {
        kind: "metadata",
        text: "Live market data could not be read, so historical prices, volumes, and liquidity observations are unavailable from that source.",
      },
    ];
  }

  if (market.completeness.status !== "incomplete") return [];

  const reason = market.completeness.reason ? ` The source said: ${market.completeness.reason}` : "";
  return [
    {
      kind: "finding",
      text: `Market search results are incomplete. The API returned ${market.completeness.pages} page(s) but may not have returned all available pools.${reason}`,
    },
  ];
}

/** Every limitation for this pool, in the order a reader would ask about them. */
function limitationsOf(
  catalogue: DiscoverRow | null,
  market: MarketPoolRecord | null,
): readonly Limitation[] {
  if (catalogue === null) {
    return [
      {
        kind: "finding",
        text: "This pool is not in the committed catalogue. Its mechanism, program identity, recorded scans, and simulation authorisation are all unknown; only live market observations are available.",
      },
      ...marketGaps(market),
    ];
  }

  return [...catalogueGaps(catalogue), ...marketGaps(market)];
}

export function PassportLimitationsSection({
  catalogue,
  market,
}: {
  readonly catalogue: DiscoverRow | null;
  readonly market: MarketPoolRecord | null;
}) {
  const limitations = limitationsOf(catalogue, market);

  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Limitations and Unresolved Questions</h2>

      {limitations.length === 0 ? (
        <p className="passport-section__hint">
          This pool has complete evidence coverage. All available observations have been
          recorded.
        </p>
      ) : (
        <LimitationList limitations={limitations} />
      )}

      <WhatYouCanDo />
    </section>
  );
}

/** The gaps themselves, each stating whether it is about the pool or about the record. */
function LimitationList({ limitations }: { readonly limitations: readonly Limitation[] }) {
  return (
    <>
      <ul className="passport-limitations">
        {limitations.map((limitation) => (
          <li key={limitation.text} className="passport-limitation">
            <span className={`passport-limitation__kind passport-limitation__kind--${limitation.kind}`}>
              {limitation.kind === "finding" ? "Finding" : "Record"}
            </span>
            <span className="passport-limitation__text">{limitation.text}</span>
          </li>
        ))}
      </ul>

      <p className="passport-section__hint">
        <strong>A finding</strong> is what is still unknown about the pool itself.{" "}
        <strong>A record</strong> is a fact about what this deployment has written down. Missing
        evidence is not a negative judgment of the pool: the questions above remain unanswered
        and cannot be resolved without additional recorded scans or protocol documentation.
      </p>
    </>
  );
}

/** What a reader can still do with a pool whose evidence is incomplete. */
function WhatYouCanDo() {
  return (
    <div className="passport-next-steps">
      <h3 className="passport-next-steps__title">What you can do</h3>
      <ul className="passport-next-steps__list">
        <li>
          <strong>Use this pool for research:</strong> Even without simulation, you can
          investigate the pool&rsquo;s market behaviour and historical coverage.
        </li>
        <li>
          <strong>Request evidence collection:</strong> If the pool&rsquo;s mechanism is unknown,
          additional scans can be recorded to authorise simulation.
        </li>
        <li>
          <strong>Check the committed catalogue:</strong> More pools are added regularly. A new
          scan might address a limitation listed here.
        </li>
      </ul>
    </div>
  );
}
