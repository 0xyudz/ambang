/**
 * Section 4: the counts, and the command that reproduces each one.
 *
 * ## Why each row carries its own check command
 *
 * "102 test files" is a claim. "`find tests -name '*.test.ts*' | wc -l`" is a claim a
 * reader can settle in ten seconds. A credibility page that publishes a number without
 * the command that reproduces it is asking to be believed rather than checked.
 *
 * ## Why the numbers come from `build-facts.ts`
 *
 * They are scanned from this repository by `npm run facts`. Typing them into the markup
 * would make them a claim about the day the page was written, and they would rot
 * silently — the one page whose job is to be checkable would be the one that is wrong.
 */
import { BUILD_FACTS } from "../../state/build-facts.js";
import { CASE_COUNT_NOTE, factRows } from "./fact-rows.js";
import type { FactRow } from "./fact-rows.js";

export function MethodCounts() {
  return (
    <section className="method" aria-labelledby="counts-heading">
      <h2 id="counts-heading">How big it is</h2>
      <p className="method__lede">
        These numbers are scanned from this repository at build time by{" "}
        <code>npm run facts</code>, not typed. A test re-runs the scan and fails if a
        published figure has gone stale.
      </p>
      <dl className="facts">
        {factRows(BUILD_FACTS).map((row) => (
          <FactItem key={row.id} row={row} />
        ))}
      </dl>
      <p className="method__note">{CASE_COUNT_NOTE}</p>
    </section>
  );
}

function FactItem({ row }: { readonly row: FactRow }) {
  return (
    <div className="facts__item">
      <dt className="facts__label">{row.label}</dt>
      <dd className="facts__value num">{row.value}</dd>
      <dd className="facts__check">
        <code>{row.check}</code>
      </dd>
    </div>
  );
}
