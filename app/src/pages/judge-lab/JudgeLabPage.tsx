/**
 * The route shell for `#/judge-lab`: one button, six checks, live numbers.
 *
 * ## Why the button exists at all
 *
 * The checks would run in a `useMemo` on mount and be green before the reader
 * arrived. That is faster and it is worse: the page's claim is that the numbers are
 * computed *now*, from the file in front of you, not baked in at build time. A button
 * makes the computation an event the reader caused, and the elapsed column makes the
 * claim checkable — a screenshot of precomputed answers could not show a time.
 *
 * ## Why the first click runs everything
 *
 * There is no per-check button. Six rows that appear together are one claim ("the
 * engine is right about six things"), and letting a reader run them one at a time
 * would invite the reading that the greens are independent evidence rather than a
 * single demonstration.
 *
 * ## Why the render lives in `LabView`
 *
 * This module owns the load and the last report; `LabView` owns the markup. Keeping
 * them apart is what lets the two states be asserted without a browser: the view is a
 * function of its props, and the props are the two things this page actually varies.
 */
import { useState } from "react";

import { LabView } from "./LabView.js";
import { JUDGE_CHECKS, runLab } from "./checks.js";
import { useJudgeTargets } from "./useJudgeTargets.js";
import { cannotRun } from "./check-types.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { trustedNow } from "../../state/run-gate.js";
import { sha256 } from "../../../../core/hash/sha256.js";
import type { LabReport } from "./checks.js";
import type { JudgeTarget } from "./check-types.js";

export function JudgeLabPage() {
  const load = useJudgeTargets();

  if (load.status === "loading") {
    return (
      <Shell>
        <p className="state">Loading the committed snapshots…</p>
      </Shell>
    );
  }
  if (load.status === "error") {
    return (
      <Shell>
        <p className="state state--error" role="alert">
          {load.message}
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      <Lab targets={load.targets} skipped={load.skipped} />
    </Shell>
  );
}

/**
 * The interactive part, mounted only once the snapshots are in hand.
 *
 * Split from the page so this component can assume a non-empty target list and has
 * no null checks: the page owns the three load states, this owns the one run.
 */
function Lab({
  targets,
  skipped,
}: {
  readonly targets: readonly JudgeTarget[];
  readonly skipped: readonly string[];
}) {
  const [report, setReport] = useState<LabReport | null>(null);
  const [running, setRunning] = useState(false);

  const run = () => {
    setRunning(true);
    void runLab({
      targets,
      config: APP_CONFIG,
      hasher: sha256,
      // The clock the receipt row stamps into the receipt it issues. The gates on the
      // targets were computed from one instant already; a fresh read here would be a
      // second one, so the row hashes the instant the decision was made against.
      now: trustedNow,
    })
      .then((next) => {
        setReport(next);
        setRunning(false);
      })
      .catch((cause: unknown) => {
        // A thrown check is already a red row (`checks.ts` wraps each one); this
        // catches the runner itself, so the page never sits on "running" forever.
        setReport(failedLab(describe(cause)));
        setRunning(false);
      });
  };

  return (
    <LabView
      report={report}
      running={running}
      targetCount={targets.length}
      skipped={skipped}
      onRun={run}
    />
  );
}

/**
 * A report with every row failed for one reason, used when the runner itself throws.
 *
 * The alternative — leaving the last report on screen — would show greens beside a
 * failure the reader cannot see. `runLab` already turns a thrown *check* into a red
 * row; this is the same idea one level up.
 */
function failedLab(reason: string): LabReport {
  return {
    results: JUDGE_CHECKS.map((check) => ({
      id: check.id,
      name: check.name,
      why: check.why,
      outcome: cannotRun(`The judge lab could not run: ${reason}`),
      elapsedMs: 0,
    })),
    passed: 0,
    total: JUDGE_CHECKS.length,
    elapsedMs: 0,
  };
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** The heading and the lede, shared by the three load states. */
function Shell({ children }: { readonly children: React.ReactNode }) {
  return (
    <section className="lab">
      <header className="lab__header">
        <h1>Judge lab</h1>
        <p className="lab__lede">
          Six claims, one button. Each row shows what the engine produced, what it was
          compared against, and how long it took.
        </p>
      </header>
      {children}
    </section>
  );
}
