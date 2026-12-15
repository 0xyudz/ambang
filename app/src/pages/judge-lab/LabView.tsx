/**
 * The judge lab's render, with no state and no loading.
 *
 * ## Why this is separate from the page
 *
 * `JudgeLabPage` owns two things the view must not know about: it loads the snapshots,
 * and it holds the report from the last run. This module takes both as props and
 * renders. That split is what lets a test assert the two states that matter — before a
 * run and after one — without mounting React, faking a fetch, or clicking a button.
 *
 * ## Why the before-state is prose rather than six grey rows
 *
 * A row with no value looks like a result that has not loaded yet, and six of them
 * would read as six pending claims. The page instead names what the button will do, so
 * the absence of numbers is clearly the absence of a run.
 *
 * ## Why the skipped count is stated
 *
 * A snapshot whose venue has no configured fee tier is dropped rather than run on an
 * invented fee. Showing the skip means the reader can see that the lab covers 2 of 3
 * files and why, instead of assuming it covered everything.
 *
 * ## Why the run bar is a card and the button is the product's primary
 *
 * The bar is the one thing a reader acts on, so it is framed: the button sits on the white
 * card with the coverage line beside it, and the button uses the shared `.ui-button--primary`
 * rather than a private `.lab__button` that had its own radius, padding and hover. Before that
 * change the lab's only control was the one control in the product that did not look like the
 * product's controls.
 */
import { CheckRow } from "./CheckRow.js";
import { buttonLabel, summaryText } from "./lab-copy.js";
import type { LabReport } from "./checks.js";

export type LabViewProps = {
  readonly report: LabReport | null;
  readonly running: boolean;
  /** How many snapshots this run covers. Not always the number committed. */
  readonly targetCount: number;
  readonly skipped: readonly string[];
  readonly onRun: () => void;
};

/** One button, the summary line, and either the prose or the six rows. */
export function LabView({ report, running, targetCount, skipped, onRun }: LabViewProps) {
  return (
    <>
      <div className="ui-card lab__bar">
        <button className="ui-button ui-button--primary" type="button" onClick={onRun} disabled={running}>
          {buttonLabel(report, running)}
        </button>
        <p className="lab__summary num" role="status">
          {summaryText(report, targetCount)}
        </p>
      </div>
      {report === null ? <Before /> : <Results report={report} />}
      {skipped.length === 0 ? null : <Skipped reasons={skipped} />}
    </>
  );
}

/**
 * What the page says before the first run.
 *
 * It states the two limits plainly: nothing is precomputed, and the checks are about
 * arithmetic and hashing rather than about whether the model fits the reader's
 * position. A lab that implied it validated the whole product would be the one
 * dishonest thing on a page built to be honest.
 */
function Before() {
  return (
    <div className="ui-card lab__before">
      <p>
        Pressing the button runs six checks against the snapshots committed in{" "}
        <code>data/snapshots/</code>, using the same engine module that{" "}
        <code>npm run verify</code> imports. Nothing is precomputed and no value is
        stored: every number below is produced by this click.
      </p>
      <p className="lab__note">
        The checks cover arithmetic and hashing. They do not tell you whether the model
        is right for your position — see the{" "}
        <a href="#/methodology">methodology page</a> for that.
      </p>
    </div>
  );
}

/** The six rows, in the order the runner produced them. */
function Results({ report }: { readonly report: LabReport }) {
  return (
    <section className="lab__section">
      <h2 className="ui-section-head__title">The six checks</h2>
      <ol className="lab__results">
        {report.results.map((result) => (
          <CheckRow key={result.id} result={result} />
        ))}
      </ol>
    </section>
  );
}

/**
 * The snapshots the lab could not use.
 *
 * A heading rather than a bare paragraph: a sentence that begins "USDT / USDC (4sC7TFsm…) on
 * 2026-12-02 has no known fee tier." under a results list reads as one more check result. The
 * heading says what the block is — files this run did not cover — and the list gives each one
 * its own line so two skipped dates are visibly two.
 */
function Skipped({ reasons }: { readonly reasons: readonly string[] }) {
  return (
    <section className="lab__section">
      <h2 className="ui-section-head__title">Snapshots this run did not cover</h2>
      <ul className="lab__skipped">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </section>
  );
}
