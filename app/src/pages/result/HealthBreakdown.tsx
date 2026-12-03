/**
 * The four components of the score, as four bars with their points and maximum.
 *
 * ## Why the bars are separate rather than one number
 *
 * A single 0-100 figure is the black box this product exists to replace. The
 * breakdown is what makes the number arguable: a reader can see that a position
 * lost points on time in range and not on cost ratio, and can disagree with the
 * weighting rather than with the total.
 *
 * ## Why the incomplete case is a different rendering, not a different colour
 *
 * A component with no data must not look like a component that scored zero. Zero
 * is a measured bad result; missing is not a result at all. So an incomplete
 * score reads `Not enough data`, the total is muted, and the offending row says
 * why it is empty. Colouring it red would be the reskin mistake in visual form.
 *
 * The label comes from `COMPONENT_LABEL` keyed by `Component.id`, never from the
 * array position, so a reordered component list cannot mislabel a bar.
 */
import { COMPONENT_LABEL, COMPONENT_SCALE, HEALTH_DISCLOSURE } from "../../../../core/verdict/component-labels.js";
import { HEALTH_BAND_VERDICT, HEALTH_BAND_WORD } from "../../../../core/verdict/health-band.js";
import { formatNumberTrimmed } from "../../../../core/format/usd.js";
import type { Component } from "../../../../core/engine/score/components.js";
import type { HealthResult } from "../../../../core/engine/score/position-health.js";

export function HealthBreakdown({ health }: { readonly health: HealthResult }) {
  return (
    <section className="health" aria-label="Position health">
      <header className="health__head">
        <h2 className="health__title">Ambang {HEALTH_BAND_WORD[health.band]}</h2>
        <p className={health.isComplete ? "health__total" : "health__total health__total--muted"}>
          {formatNumberTrimmed(health.total, 1)}
          <span className="health__max"> / {formatNumberTrimmed(health.max, 0)}</span>
        </p>
        <p className="health__verdict">{HEALTH_BAND_VERDICT[health.band]}</p>
      </header>

      <ul className="health__bars">
        {health.components.map((component) => (
          <HealthBar key={component.id} component={component} />
        ))}
      </ul>

      <p className="health__disclosure">{HEALTH_DISCLOSURE}</p>
    </section>
  );
}

/**
 * One bar. The width is the measured share, and the text states the raw points so
 * a reader can check the bar against the number instead of trusting the drawing.
 */
function HealthBar({ component }: { readonly component: Component }) {
  return (
    <li className="health-bar" data-missing={component.isMissing}>
      <div className="health-bar__row">
        <span className="health-bar__label">{COMPONENT_LABEL[component.id]}</span>
        <span className="health-bar__points num">
          {formatNumberTrimmed(component.points, 1)}/{formatNumberTrimmed(component.max, 0)}
        </span>
      </div>
      <div
        className="health-bar__track"
        role="img"
        aria-label={`${COMPONENT_LABEL[component.id]}: ${component.detail}`}
      >
        <div className="health-bar__fill" style={{ width: `${sharePct(component)}%` }} />
      </div>
      <p className="health-bar__detail">
        {component.isMissing ? `Not measured: ${COMPONENT_SCALE[component.id]}` : component.detail}
      </p>
    </li>
  );
}

/**
 * The bar's width, as a percentage of this component's own maximum.
 *
 * Guarded against `max === 0`, which a config with a zero weight would produce:
 * `0 / 0` is `NaN`, and `width: NaN%` silently collapses the bar to nothing,
 * which reads as a zero score.
 */
function sharePct(component: Component): number {
  if (component.max <= 0) return 0;
  const share = component.points / component.max;
  return Math.min(100, Math.max(0, share * 100));
}
