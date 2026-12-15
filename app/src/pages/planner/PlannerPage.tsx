/**
 * Planner: the workspace that turns one pool into one configured position.
 *
 * ## Why this page exists rather than the nav linking straight to the configurator
 *
 * The configurator is a form. A reader who clicks `Planner` wants to know what Planner is for
 * before they are handed four inputs, and — on this repository — that the pool they will be
 * offered cannot be simulated at all. The landing page states both, and then offers the one door
 * that does work.
 *
 * ## Why the composition follows the design sheet
 *
 * The sheet's workspace is five regions, and each answers a different question in the order a
 * reader asks it: which pool (select bar), may it be run and how old is the file (status), what is
 * in it (overview), what position would I open with (configuration), and what can I do next
 * (results / risk / actions). Laid out as a column of prose instead — which is what this page was —
 * every one of those questions still had an answer, and none of them had a place.
 *
 * ## Why nothing on the page is a result
 *
 * The sheet's bottom-left panel states expected yield, impermanent loss and fee income. Those are
 * engine outputs and no run has happened here. The panel keeps its slot and says so, and the one
 * door it offers is the `result` step from `plannerSteps`, gated by the same rule.
 *
 * ## Why the form is entered from the bar and nowhere else
 *
 * The select bar's `Start planning` is the page's one link to `#/size?pool=…`. Before this, the
 * configuration panel and the results panel carried their own copies of the same href, so the page
 * offered one destination three times. The bar keeps it because that is the row naming the pool.
 */
import { FocusPoolStatus } from "../context/FocusPoolStatus.js";
import { PlannerActions } from "./PlannerActions.js";
import { PlannerConfigPreview } from "./PlannerConfigPreview.js";
import { PlannerOverview } from "./PlannerOverview.js";
import { PlannerResults } from "./PlannerResults.js";
import { PlannerRisk } from "./PlannerRisk.js";
import { PlannerScope } from "./PlannerScope.js";
import { PlannerSelectBar } from "./PlannerSelectBar.js";
import { ScreenHead } from "../../components/ScreenHead.js";
import { plannerSteps } from "./planner-steps.js";
import { useFocusPool } from "../context/useFocusPool.js";

export function PlannerPage() {
  const focus = useFocusPool(null);
  const ready = focus.status === "ready" ? focus : null;
  const pool = ready === null ? null : ready.entry.pool;

  return (
    <section className="section-page planner">
      <ScreenHead
        trail={[]}
        title="Position planning workspace"
        lede="Plan a position with the evidence this build actually holds: the pool's recorded series, the range it would open with, and what Ambang can and cannot say about it."
      />

      <div className="planner__top">
        <PlannerSelectBar focus={focus} />
        <FocusPoolStatus focus={focus} />
      </div>

      {ready === null ? null : (
        <>
          <div className="planner__main">
            <PlannerOverview snapshot={ready.snapshot} />
            <PlannerConfigPreview snapshot={ready.snapshot} />
          </div>

          <div className="planner__bottom">
            <PlannerResults steps={plannerSteps(pool)} capability={ready.capability} />
            <PlannerRisk
              snapshot={ready.snapshot}
              pool={ready.entry.pool}
              capability={ready.capability}
            />
            <PlannerActions pool={ready.entry.pool} />
          </div>
        </>
      )}

      <PlannerScope />
    </section>
  );
}
