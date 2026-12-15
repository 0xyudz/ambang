/**
 * The sheet's "Risk Assessment" panel: the four classifications, as a ring and a tick list.
 *
 * ## Why the ring is a count and not a grade
 *
 * The sheet's card reads "Low Risk" inside a half-ring, which is a score — and a score is the one
 * thing this product may not draw without a method behind it. There is no function anywhere in the
 * engine that turns these four findings into a risk level, and inventing one here would be a new
 * claim wearing a chart's clothes.
 *
 * So the ring draws what *is* arithmetic: how many of the four classifications were established
 * from committed evidence. Three of four measured is a real share of a real denominator, and its
 * centre says `3/4 established` rather than a grade. A pool with complete evidence of a
 * concentrated exit counts the same as one with complete evidence of a dispersed one — which is
 * exactly why the ring cannot be read as "low risk".
 *
 * ## Why the rows come from the passport's own builder
 *
 * `passportRowsOf` is the function the pool page's passport uses, taking the mechanism, the
 * capability and the two scans. A second copy of this list on the Planner is how the ring on one
 * page comes to count a scan the other page says was never recorded.
 */
import { Icon } from "../../components/Icon.js";
import { PassportList, PassportRing, passportRowsOf } from "../discover/PassportCard.js";
import { basisPanel } from "../basis/basis-lines.js";
import { exitPanel } from "../exit/exit-lines.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import type { Capability } from "../../state/capability.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function PlannerRisk({
  snapshot,
  pool,
  capability,
}: {
  readonly snapshot: Snapshot;
  readonly pool: string;
  readonly capability: Capability;
}) {
  const exit = exitPanel(useExitDependency({ pool }), pool);
  const basis = basisPanel(useWrapperBasis({ pool }));
  const rows = passportRowsOf({
    type: snapshot.pool.type ?? null,
    capability,
    exit,
    basis,
  });

  return (
    <section className="ui-card planner-risk" aria-labelledby="planner-risk-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="planner-risk-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="shield" />
          </span>
          Risk assessment
        </h2>
      </div>

      <div className="planner-risk__body">
        <PassportRing rows={rows} />
        <PassportList rows={rows} />
      </div>

      <p className="ui-hint ui-hint--muted">
        The ring counts how many of the four classifications were established, not how safe the
        pool is. Ambang has no function that turns these findings into a risk level.
      </p>
    </section>
  );
}
