/**
 * The assumptions panel for a pool that has live market data and no committed record.
 *
 * ## Why this is not `StrategyAssumptionsPanel`
 *
 * The committed panel prints seven values, because a Planner result named all seven. A
 * live-only pool knows three of them and cannot know the other four — not because the API
 * omitted them, but because they are outputs of a Planner run that does not exist. Printing
 * the same grid with `Unknown` in four cells would lose the reasons, and the reasons are the
 * whole content: "no run exists for an unverified pool" tells a reader what would change,
 * while `Unknown` tells them nothing and reads like a defect.
 *
 * So each unknown is printed with its own sentence, and the two kinds of unknown are kept
 * apart — a value the provider did not report, and a value nothing could have produced yet.
 *
 * ## Why the mechanism is never filled from the venue name
 *
 * `raydium-clmm` looks like it names a mechanism, and promoting that into one is exactly the
 * inference R41 exists to refuse. The venue is a hint; verification is the finding.
 */
import type { LiveAssumption } from "./useStrategyAutopsy.js";

export function LiveAssumptionsPanel({
  assumptions,
}: {
  readonly assumptions: readonly LiveAssumption[];
}) {
  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Strategy Assumptions</h2>
      <p className="ui-hint">
        These come from the live market record. The four that a Planner run would supply are
        unknown, and each says why — none is filled with a default, because a default would
        be a strategy this module invented on the reader's behalf.
      </p>
      <dl className="research-assumptions-grid">
        {assumptions.map((assumption) => (
          <Assumption key={assumption.label} assumption={assumption} />
        ))}
      </dl>
    </section>
  );
}

/**
 * One assumption: the value when it is known, the reason when it is not.
 *
 * The `unknown` class is applied only to the reason, so a reader scanning the grid sees
 * which cells are facts and which are gaps without reading every sentence.
 */
function Assumption({ assumption }: { readonly assumption: LiveAssumption }) {
  return (
    <div className="research-assumption">
      <dt className="research-assumption__label">{assumption.label}</dt>
      {assumption.value !== null ? (
        <dd className="research-assumption__value">{assumption.value}</dd>
      ) : (
        <dd className="research-assumption__value research-assumption__value--unknown">
          Unknown
          <span className="ui-hint ui-hint--muted"> — {assumption.reason}</span>
        </dd>
      )}
    </div>
  );
}
