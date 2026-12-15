/**
 * Pool Risk Observations Section — evidence-backed observations about pool risks.
 *
 * ## Why each observation is its own component
 *
 * Every observation answers a different question from a different field, and each has an
 * "it was recorded" branch and an "it was not" branch that must be worded differently. One
 * component holding all four would be one function with eight branches, and the wording for
 * "no exit scan" would sit beside the wording for "can this be simulated" — two findings a
 * reader must not conflate.
 *
 * ## Why the mechanism is read from `snapshot.pool.type`
 *
 * `DiscoverRow` has no `mechanism` field. The recorded mechanism is `snapshot.pool.type`, a
 * `"clmm" | "cp" | "unknown"` union. An earlier version read a field that does not exist and
 * threw on every committed pool.
 */
import { RuleLine } from "../../components/RuleLine.js";
import { liveCapability } from "../discover/LivePoolCard.js";
import { mechanismWord } from "../discover/card-links.js";
import type { Capability } from "../../state/capability.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export function PassportRiskSection({ catalogue }: { readonly catalogue: DiscoverRow | null }) {
  if (!catalogue) {
    return <LiveOnlyRiskSection />;
  }

  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Risk Observations</h2>

      <div className="passport-observations">
        <MechanismObservation catalogue={catalogue} />
        <ScanObservation
          title="Exit Dependency Scan"
          recorded={catalogue.coverage.exit}
          present="An exit-dependency scan has been recorded for this pool. This scan identifies which tokens cannot be withdrawn and which wrap other tokens, helping you understand the actual asset exposure of a position."
          absent="No exit-dependency scan has been recorded. This means the token wrapping structure is unknown, which could affect your understanding of position risk."
        />
        <ScanObservation
          title="Wrapper Basis Scan"
          recorded={catalogue.coverage.basis}
          present="A wrapper-basis scan has been recorded. This identifies which wrapped tokens are supported and their basis cost, helping you understand the actual cost of maintaining exposure through wrappers."
          absent="No wrapper-basis scan has been recorded. This means the cost of maintaining positions through wrapped tokens is unknown."
        />
        <CapabilityObservation capability={catalogue.capability} />
      </div>

      <p className="passport-section__hint">
        These observations are based on committed evidence. They do not constitute a risk
        rating or recommendation. Each observation names exactly what is known and what
        remains unknown.
      </p>
    </section>
  );
}

/**
 * What the recorded mechanism is, and what it does and does not permit.
 *
 * ## Why this reads the mechanism word rather than the raw type id
 *
 * It printed `This pool operates as a clmm market maker` — the wire value in lower case, in
 * the middle of an English sentence, on the one surface whose job is to explain a pool to a
 * reader. `mechanismWord` is the table every other surface uses ("Concentrated liquidity"), so
 * the Passport now says the same phrase Discover and the Result header say.
 *
 * ## Why the "if it uses DLMM" hedge is gone
 *
 * The recorded type is one of `clmm`, `cp` or `unknown`, and the `unknown` case is handled by
 * the branch below. So for a pool that reaches this branch the mechanism *is* known, and the
 * sentence "if this pool uses DLMM or another unsupported mechanism, simulation is not
 * available" was a conditional about a fact the record had already settled. It is replaced by
 * what the engine actually supports, stated as the limit it is.
 */
function MechanismObservation({ catalogue }: { readonly catalogue: DiscoverRow }) {
  const poolType = catalogue.snapshot?.pool.type ?? null;
  const known = poolType !== null && poolType !== "unknown";

  return (
    <article className="passport-observation">
      <h3 className="passport-observation__title">Mechanism Classification</h3>
      <p className="passport-observation__content">
        {known ? (
          <>
            This pool operates as a <strong>{mechanismWord(poolType)}</strong> market maker. The
            engine has a model for concentrated-liquidity and constant-product pools, so this
            mechanism is one it can simulate — whether a particular run is authorized is a
            separate decision, made by the server from this pool&rsquo;s evidence.
          </>
        ) : (
          <>
            The mechanism for this pool could not be determined from available data. This means
            simulation cannot be authorized without manual evidence collection.
          </>
        )}
      </p>
    </article>
  );
}

/** One recording, and what its presence or absence means for a reader. */
function ScanObservation({
  title,
  recorded,
  present,
  absent,
}: {
  readonly title: string;
  readonly recorded: boolean;
  readonly present: string;
  readonly absent: string;
}) {
  return (
    <article className="passport-observation">
      <h3 className="passport-observation__title">{title}</h3>
      <p className="passport-observation__content">{recorded ? present : absent}</p>
    </article>
  );
}

/**
 * A scan that is known not to have run, for a pool with no capture at all.
 *
 * ## Why this is a separate component from `ScanObservation`
 *
 * `ScanObservation` answers "was this recorded?" for a committed row, so it needs both
 * wordings: what the scan found, and what its absence means. A live-only pool has no such
 * question — no capture exists, so no scan could have run — and there is no truthful
 * sentence about what the scan found.
 *
 * The first version of the live-only section reused `ScanObservation` and passed
 * `present: ""` to satisfy the parameter. That typechecked, and it would have rendered an
 * empty paragraph the moment anyone flipped `recorded` to `true`. A component that cannot
 * express the fact is better than a prop that can hold a lie: this one has no `present` at
 * all, so the mistake is unavailable rather than merely discouraged.
 */
function UnrecordedScan({ title, absent }: { readonly title: string; readonly absent: string }) {
  return (
    <article className="passport-observation">
      <h3 className="passport-observation__title">{title}</h3>
      <p className="passport-observation__content">{absent}</p>
    </article>
  );
}

/**
 * The capability verdict, worded from the canonical `CapabilityState` values.
 *
 * Takes a `Capability` rather than a `DiscoverRow` so a live-only pool can render the same
 * observation: the live card computes a real `research-only` capability with a real reason,
 * and this section must show it rather than a separate sentence of its own.
 */
function CapabilityObservation({ capability }: { readonly capability: Capability }) {
  return (
    <article className="passport-observation">
      <h3 className="passport-observation__title">Capability Status</h3>
      <p className="passport-observation__content">{capabilitySentence(capability)}</p>
      {/*
        The state's *meaning* is the table below; the *reason* is the classifier's own
        sentence, and until Phase 10.9.8 this section printed only the first. A reader who
        opened the Passport — the one surface whose job is to explain a pool — was told
        "required evidence is missing or incomplete" without being told which check failed,
        while Discover and Intelligence both printed the rule id for the same pool.

        `RuleLine` is reused rather than re-worded so the three surfaces cannot drift, and it
        renders `rule: null` as a bare sentence, which is what a live-only pool carries.
      */}
      <RuleLine capability={capability} className="passport-observation__reason" />
    </article>
  );
}

/**
 * The risk section for a pool that exists only in live market data.
 *
 * ## Why this is not a single "not available" sentence
 *
 * It was, until Phase 10.9.8:
 *
 *     Risk observations require a committed pool record. This pool exists in live market
 *     data only, so detailed risk analysis is not available.
 *
 * That sentence collapsed two different facts into one. The pool is **research-only** —
 * Ambang can read it, describe its identity, and show its price — and the reason no
 * mechanism is recorded is that no capture exists for it, not that analysis is unavailable.
 * Discover's live card and the live Intelligence page both say exactly that, with the reason
 * attached, so the Passport was the only surface telling a reader less than the card they
 * arrived from.
 *
 * The capability is not invented here: it is `liveCapability()`, the same function the card
 * and the Intelligence page call, so the three cannot disagree.
 */
function LiveOnlyRiskSection() {
  const capability = liveCapability();

  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Risk Observations</h2>

      <div className="passport-observations">
        <CapabilityObservation capability={capability} />
        <UnrecordedScan
          title="Exit Dependency Scan"
          absent="No exit-dependency scan exists for this pool, because no capture has been recorded for it. The token wrapping structure is therefore unknown."
        />
        <UnrecordedScan
          title="Wrapper Basis Scan"
          absent="No wrapper-basis scan exists for this pool, because no capture has been recorded for it. The cost of maintaining exposure through wrapped tokens is therefore unknown."
        />
      </div>

      <p className="passport-section__hint">
        These observations are limited to what a live market reading can support. A mechanism,
        a program identity, and a simulation authorization all require a committed capture, and
        none has been recorded for this pool. Nothing here is a risk rating or a recommendation.
      </p>
    </section>
  );
}

/**
 * One sentence per capability state.
 *
 * A table rather than a chain of comparisons, so a new `CapabilityState` member is a
 * compile error here instead of a pool that silently reads as unavailable.
 */
function capabilitySentence(capability: Capability): string {
  const sentences: Readonly<Record<Capability["state"], string>> = {
    "simulation-available":
      "This pool can be simulated. It has committed evidence supporting mechanism classification and position analysis.",
    "research-only":
      "This pool is marked research only. Simulation is not available because required evidence (mechanism classification or authorization records) is missing or incomplete.",
    "data-unavailable":
      "This pool's capability could not be determined because no snapshot was readable. See the limitations below for what is missing.",
    "authorization-unavailable":
      "Whether this pool may be simulated could not be determined, because the authorization service did not answer. Nothing was refused, so this is a moment to retry rather than a finding about the pool.",
  };

  return sentences[capability.state];
}
