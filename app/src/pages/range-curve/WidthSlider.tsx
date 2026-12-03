/**
 * The width slider above the curve, and the readout beneath it.
 *
 * ## Why the slider is not the configurator's width field
 *
 * The configurator's field is validated input: it can be empty, it can be rejected,
 * and the form refuses to run until it is legal. This slider cannot be any of
 * those things — it moves within the sweep's own bounds, so every position is a
 * width that was measured. Sharing the component would import a validation story
 * into a control that has nothing to validate.
 *
 * ## Why the readout is text and not a floating label
 *
 * The marker on the chart already shows where the width sits. The readout says what
 * the net is there, in a sentence, because the two curves are close enough that a
 * reader cannot read a value off the y-axis to the dollar. It sits under the slider
 * rather than on the chart so it does not cover the line it describes.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdSigned } from "../../../../core/format/usd.js";
import type { CurvePoint } from "../../../../core/engine/curve/range-curve.js";

export function WidthSlider({
  widthPct,
  bounds,
  stepPct,
  onChange,
  withoutCosts,
  withCosts,
}: {
  readonly widthPct: number;
  readonly bounds: { readonly min: number; readonly max: number };
  readonly stepPct: number;
  readonly onChange: (widthPct: number) => void;
  readonly withoutCosts: CurvePoint | null;
  readonly withCosts: CurvePoint | null;
}) {
  return (
    <div className="curve-slider">
      <label className="curve-slider__label" htmlFor="curve-width">
        Width <span className="num">±{formatPctPoints(widthPct, 0)}</span>
      </label>
      <input
        id="curve-width"
        className="curve-slider__input"
        type="range"
        min={bounds.min}
        max={bounds.max}
        step={stepPct}
        value={widthPct}
        aria-describedby="curve-width-readout"
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <p className="curve-slider__readout" id="curve-width-readout">
        {readout(withoutCosts, withCosts)}
      </p>
    </div>
  );
}

/**
 * The net at this width, from the two curves.
 *
 * A missing point is stated as a fact about the sweep rather than as a zero: the
 * slider's bounds are the sweep's bounds, so the only way to be off the curve is a
 * width the engine refused, and saying which one is more useful than a dash.
 */
function readout(withoutCosts: CurvePoint | null, withCosts: CurvePoint | null): string {
  if (withoutCosts === null) return "This width was not measured by the sweep.";

  const off = `${formatUsdSigned(withoutCosts.netUsd)} net with costs excluded`;
  if (withCosts === null) return `${off}. This width has no costs-included measurement.`;

  return `${off}, ${formatUsdSigned(withCosts.netUsd)} with costs included.`;
}
