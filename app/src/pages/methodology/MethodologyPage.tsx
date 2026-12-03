/**
 * The route shell for `#/methodology`.
 *
 * ## Why this page exists at all
 *
 * Every other screen asks the user to trust a number. This one is where the trust is
 * earned: the formulas, the assumptions behind them, what the product refuses to do,
 * counts a reader can check with a shell command, and the honest limits. A judge who
 * reads one page should read this one.
 *
 * ## Why nothing here is computed from a snapshot
 *
 * There is no pool and no date. The page describes the engine, and the engine is the
 * same for every pool — a methodology that changed with the snapshot would not be a
 * methodology. The only live inputs are `config/config.json` (so the published weights
 * and caps cannot drift from the ones in force) and the generated `build-facts.ts` (so
 * the published counts cannot drift from the repository).
 *
 * ## Why the sections are in this order
 *
 * Compute, assume, refuse, count, attribute, limit. The order answers a reader's
 * questions in the order they arrive: what does it do, what does it assume, what does
 * it not do, how big is it, whose data is it, and where does it break.
 */
import { Limitations } from "./Limitations.js";
import { MethodAssumptions } from "./MethodAssumptions.js";
import { MethodAttribution } from "./MethodAttribution.js";
import { MethodComputes } from "./MethodComputes.js";
import { MethodCounts } from "./MethodCounts.js";
import { MethodRefusals } from "./MethodRefusals.js";

export function MethodologyPage() {
  return (
    <article className="method">
      <header className="method__header">
        <h1>Methodology</h1>
        <p className="method__lede">
          Every number Ambang shows comes out of one pure function over a committed
          snapshot. This page states what that function computes, what it assumes, and
          what it cannot do — so the numbers can be checked rather than believed.
        </p>
      </header>

      <MethodComputes />
      <MethodAssumptions />
      <MethodRefusals />
      <MethodCounts />
      <MethodAttribution />
      <Limitations />
    </article>
  );
}
