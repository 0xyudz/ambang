import { formatPctPoints } from "../../../../core/format/pct.js";
import type { Clamp } from "../../../../core/types/config.js";
import type { FieldState } from "./useSimulationParams.js";
import type { WidthContext } from "./width-context.js";

/**
 * Width, as a slider and a number field bound to one value.
 *
 * The slider is not a substitute for the field. A user who already knows their
 * number should be able to type it, and a user who does not should be able to feel
 * the range move. Both write the same state, so they cannot disagree.
 *
 * `bounds` is a required prop, and it arrives already capped at
 * `MAX_SIMULATABLE_WIDTH_PCT` rather than at the configured 100: a 100% half-width
 * has a lower bound of zero, which the engine refuses, so offering it would be
 * offering a value that cannot produce a result. The cap lives in the caller
 * (`fieldBounds`) so this component holds no opinion about config.
 *
 * The line underneath is the only place this page reports a measured outcome, and
 * it disappears when it cannot be computed. That is deliberate: "0% of days in
 * range" is a claim, and an absent line is not.
 */

/** Marks on the track, so the slider has landmarks instead of a bare scale. */
const MARK_FRACTIONS = [1, 5, 10, 25, 50] as const;

export function WidthInput({
  field,
  onChange,
  context,
  bounds,
}: {
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly context: WidthContext | null;
  readonly bounds: Clamp;
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor="width">
        Half-width around the entry price
      </label>
      <WidthControls field={field} onChange={onChange} bounds={bounds} />
      <p className="field__note" id="width-note">
        {field.error ?? contextNote(context)}
      </p>
    </div>
  );
}

function WidthControls({
  field,
  onChange,
  bounds,
}: {
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly bounds: Clamp;
}) {
  const numeric = Number(field.raw.trim());
  const sliderValue = Number.isFinite(numeric) ? clampSlider(numeric, bounds) : bounds.min;

  return (
    <>
      <div className="width-input">
        <WidthNumber field={field} onChange={onChange} bounds={bounds} />
        <span className="width-input__unit">%</span>
        <input
          className="width-input__slider"
          type="range"
          min={bounds.min}
          max={bounds.max}
          step={1}
          value={sliderValue}
          aria-label="Width slider"
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <div className="width-input__marks" aria-hidden="true">
        {marksFor(bounds).map((mark) => (
          <span key={mark}>{formatPctPoints(mark, 0)}</span>
        ))}
      </div>
    </>
  );
}

/**
 * The landmarks, ending at whatever the real maximum is.
 *
 * The last mark is derived rather than written as a literal, so a narrowed
 * config shows a track that ends where it actually ends. A fixed `99` beside a
 * `max` of 40 would draw a scale the slider cannot reach.
 */
function marksFor(bounds: Clamp): readonly number[] {
  const inside = MARK_FRACTIONS.filter((mark) => mark > bounds.min && mark < bounds.max);
  return [bounds.min, ...inside, bounds.max];
}

function WidthNumber({
  field,
  onChange,
  bounds,
}: {
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly bounds: Clamp;
}) {
  return (
    <input
      id="width"
      className="field__input num width-input__number"
      type="number"
      min={bounds.min}
      max={bounds.max}
      step={0.5}
      inputMode="decimal"
      value={field.raw}
      aria-invalid={field.error !== null}
      aria-describedby="width-note"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/**
 * `null` means "nothing honest to say", and the caller renders no line at all.
 * The width itself is already visible in the field above.
 */
function contextNote(context: WidthContext | null): string {
  if (context === null) {
    return "The share of days inside these bounds cannot be computed for this window.";
  }

  return (
    `${formatPctPoints(context.fractionInRange * 100, 0)} of the last ${context.days} days sat ` +
    "inside these bounds. Time in range is approximated from daily candles: they carry a high " +
    "and a low, not the order they happened in."
  );
}

/** The slider cannot represent a value outside its own range, but the field can. */
function clampSlider(value: number, bounds: Clamp): number {
  if (value < bounds.min) return bounds.min;
  if (value > bounds.max) return bounds.max;
  return value;
}
