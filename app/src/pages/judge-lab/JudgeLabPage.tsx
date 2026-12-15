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
 *
 * ## Why the load states are framed rather than a bare paragraph
 *
 * The page used to answer both of them with one `<p>`: "Loading the committed
 * snapshots…" for two seconds, then the lab. A single grey line under a 36px heading
 * reads as a screen that has not been built yet, and on a page whose whole argument is
 * "this is a finished, checkable thing" that is the wrong first impression. The load
 * states now say what is being read and how many files it covers, and the failure state
 * is a card that names the failure and the two places a reader can still go.
 */
import { useState } from "react";

import { LabView } from "./LabView.js";
import { JUDGE_CHECKS, runLab } from "./checks.js";
import { useJudgeTargets } from "./useJudgeTargets.js";
import { cannotRun } from "./check-types.js";
import { Loading } from "../../components/Loading.js";
import { Blocked } from "../../components/Blocked.js";
import { ScreenHead } from "../../components/ScreenHead.js";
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
        <LoadingLab />
      </Shell>
    );
  }
  if (load.status === "error") {
    return (
      <Shell>
        <LabUnavailable message={load.message} />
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
 * What the page shows while the snapshots and their decisions are being read.
 *
 * ## Why three skeleton rows and not a spinner
 *
 * The lab's finished shape is a bar and a column of rows. Drawing that shape while it
 * loads means the page does not jump when the data arrives, and it tells the reader what
 * is coming. The rows carry no value, no verdict and no time — the skeleton is a
 * placeholder, and a placeholder that showed `—` in a value column would read as six
 * failed checks, which is exactly the confusion `LabView`'s before-state exists to avoid.
 *
 * ## Why the sentence names both steps
 *
 * Loading is not one read: the catalogue is read, then each snapshot is loaded, then the
 * server is asked about each pool. Saying so means a reader who waits two seconds knows
 * the wait is work rather than a hang.
 */
function LoadingLab() {
  return (
    <div className="lab__loading">
      <Loading>
        Reading the catalogue, then asking the server about each pool before the checks can run.
      </Loading>
      <ol className="lab__skeleton" aria-hidden="true">
        {JUDGE_CHECKS.map((check) => (
          <li key={check.id} className="lab__skeleton-row">
            <span className="lab__skeleton-line lab__skeleton-line--name" />
            <span className="lab__skeleton-line lab__skeleton-line--value" />
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * The lab could not be prepared, so nothing was checked.
 *
 * ## Why this is the shared `Blocked` card
 *
 * The failures it reports are about this deployment — an empty catalogue, an authorization
 * service that could not be asked — and none of them is a verdict on a pool. It used to be a red
 * paragraph under the heading, then a private card with its own title/body/note/way rules; both
 * are now the one card the rest of the product uses, so the lab cannot drift from the Result page
 * or the two chart screens in how it words a blocked state.
 *
 * The two ways out are the two things that still work without the lab: the methodology page, which
 * explains what the checks would have proven, and Discover, which is where a reader can see the
 * committed snapshots for themselves.
 */
function LabUnavailable({ message }: { readonly message: string }) {
  return (
    <Blocked
      title="The judge lab could not be prepared"
      message={message}
      note={
        "Nothing was checked, so this screen claims nothing about the engine. This is a failure of " +
        "this deployment, not a verdict on any pool."
      }
      ways={[
        { href: "#/methodology", label: "How the figures are computed" },
        { href: "#/discover", label: "See the committed pools" },
      ]}
    />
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
      // targets came from the server, which read its own clock; this is the browser's
      // instant for the rows that hash something locally, and it is never sent with a
      // request — the run route reads the server's clock.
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

/**
 * The heading and the lede, shared by the three load states.
 *
 * ## Why this now composes the shared head instead of its own `h1` rule
 *
 * The lab carried a private `.lab__header h1` with its own size and weight, which made it
 * the one page whose title did not match the rest of the product: every other screen opens
 * with `.ui-page-head`'s display face, tracking and rhythm. A judge arriving from Discover
 * saw a heading set in a different system. The shared head is the same three elements —
 * eyebrow, title, lede — so the lab adopts it rather than restating it, and the eyebrow is
 * what tells a reader this screen is not one of the four product areas.
 */
function Shell({ children }: { readonly children: React.ReactNode }) {
  return (
    <section className="ui-page lab">
      {/*
       * The judge lab is a reference screen, not one of the four areas, so it has no trail
       * to climb and no area to mark. `ScreenHead` appends the title as the trailing
       * `aria-current` element, which is the true statement here: this is a page reached
       * from the footer, and it is where the reader is.
       */}
      <ScreenHead
        trail={[]}
        title="Judge lab"
        lede="Six claims, one button. Each row shows what the engine produced, what it was compared against, and how long it took."
      />
      {children}
    </section>
  );
}
