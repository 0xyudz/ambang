/**
 * Historical Coverage display — what data actually exists, and its provenance.
 *
 * States the true observed window, the freshness of the read, the completeness verdict the bridge
 * attached, and the origin. It never claims coverage the data does not have.
 *
 * ## Why the rows live in `CoverageRows.tsx`
 *
 * The panel is a heading plus three blocks, and the blocks are the part with the claims in them:
 * the six rows, the bridge's caveats, and the notes. Held here they pushed the function past the
 * size limit — a lint rule standing in for "this function answers more than one question".
 *
 * ## Why the coverage arithmetic is in `coverage-observations.ts`
 *
 * The percentage, the tone, and the wording are the claims this panel makes, and a claim that only
 * exists inside a component cannot be asserted. As pure functions they can be called directly,
 * and the rows render what they return.
 */
import { CoverageIssues, CoverageNotes, CoverageRows } from "./CoverageRows.js";
import type { CoverageData } from "./CoverageRows.js";

export function HistoricalCoveragePanel({ data }: { readonly data: CoverageData }) {
  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Data coverage &amp; provenance</h2>
      <CoverageRows data={data} />
      <CoverageIssues data={data} />
      <CoverageNotes />
    </section>
  );
}
