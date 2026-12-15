import { formatPctPoints } from "../../../../core/format/pct.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { Clamp } from "../../../../core/types/config.js";
import type { FieldState } from "./useSimulationParams.js";
import type { SeriesWords } from "./sizing-subject.js";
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
  words = COMMITTED_WORDS,
}: {
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly context: WidthContext | null;
  readonly bounds: Clamp;
  /** The vocabulary of the series: a live response's candles are hourly, not daily. */
  readonly words?: SeriesWords;
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor="width">
        Half-width around the entry price <span className="field__flag">Required</span>
      </label>
      <WidthControls field={field} onChange={onChange} bounds={bounds} />
      <p
        className={field.error === null ? "field__note" : "field__note field__note--error"}
        id="width-note"
      >
        {field.error ?? contextNote(context, words)}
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
 *
 * ## Why the unit comes from the caller
 *
 * "68% of the last 90 days sat inside these bounds" is a claim about time, and it was written when
 * every series this screen could read was daily. A live response carries hourly candles, so the
 * same sentence would describe fifteen hours as ninety days. The interval is not re-measured here:
 * the subject that owns the series knows its resolution and hands down the word.
 */
function contextNote(context: WidthContext | null, words: SeriesWords): string {
  if (context === null) {
    return (
      `The share of the window inside these bounds cannot be computed for this ${words.series}.`
    );
  }

  return (
    `${formatPctPoints(context.fractionInRange * 100, 0)} of the last ${context.days} ` +
    `${context.days === 1 ? words.unit : words.units} sat inside these bounds. Time in range is ` +
    `approximated from ${words.adjective} candles: they carry a high and a low, not the order ` +
    "they happened in."
  );
}

/** The slider cannot represent a value outside its own range, but the field can. */
function clampSlider(value: number, bounds: Clamp): number {
  if (value < bounds.min) return bounds.min;
  if (value > bounds.max) return bounds.max;
  return value;
}
