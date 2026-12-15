import type { Clamp } from "../../../../core/types/config.js";
import type { FieldState } from "./useSimulationParams.js";
import type { LookbackOption } from "./bounds-preview.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { SeriesWords } from "./sizing-subject.js";

/**
 * Lookback, as presets plus a custom field.
 *
 * A preset longer than the snapshot's history is disabled and states the depth it
 * would need. The ceiling is a measured property of the data — the deepest Solana
 * pool found in Phase 0 carried 625 daily candles, a deep SOL/USDC pool 183 — so a
 * user who cannot see it will read the refusal as a broken product rather than as
 * thin history.
 *
 * The custom field stays editable even when every preset is disabled: a window
 * the data cannot fill is a legitimate thing to type, and the reason it cannot run
 * is reported by the bounds preview rather than pre-empted here.
 *
 * `bounds` is a required prop so the field's `min`/`max` are the same numbers the
 * clamp enforces, and so a test can render this with a narrowed config.
 */
export function LookbackInput({
  field,
  onChange,
  options,
  availableDays,
  bounds,
  words = COMMITTED_WORDS,
}: {
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly options: readonly LookbackOption[];
  readonly availableDays: number;
  readonly bounds: Clamp;
  /**
   * The vocabulary of the series being sized.
   *
   * Optional and defaulted to the committed words, because the committed path is the one every
   * caller named before a live series could be sized, and its sentences must not move. A live
   * response carries hourly candles, and "This snapshot holds 15 days of history" would be a
   * factor-of-24 overstatement of what the reader has.
   */
  readonly words?: SeriesWords;
}) {
  return (
    <div className="field">
      <span className="field__label" id="lookback-label">
        Lookback window <span className="field__flag">Required</span>
      </span>
      <PresetRow
        field={field}
        onChange={onChange}
        options={options}
        bounds={bounds}
        words={words}
      />
      <p className={field.error === null ? "field__note" : "field__note field__note--error"}>
        {field.error ??
          `This ${words.series} holds ${availableDays} ${availableDays === 1 ? words.unit : words.units} ` +
            "of history. A longer window cannot be simulated."}
      </p>
    </div>
  );
}

function PresetRow({
  field,
  onChange,
  options,
  bounds,
  words,
}: {
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly options: readonly LookbackOption[];
  readonly bounds: Clamp;
  readonly words: SeriesWords;
}) {
  return (
    <div className="lookback" role="group" aria-labelledby="lookback-label">
      {options.map((option) => (
        <PresetButton key={option.days} option={option} field={field} onChange={onChange} words={words} />
      ))}
      <input
        className="field__input num lookback__custom"
        type="number"
        min={bounds.min}
        max={bounds.max}
        step={1}
        inputMode="numeric"
        aria-label={`Custom lookback in ${words.units}`}
        aria-invalid={field.error !== null}
        value={field.raw}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function PresetButton({
  option,
  field,
  onChange,
  words,
}: {
  readonly option: LookbackOption;
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly words: SeriesWords;
}) {
  return (
    <button
      type="button"
      className="lookback__preset"
      aria-pressed={field.raw === String(option.days)}
      disabled={!option.available}
      title={option.reason ?? `${option.days} ${words.units}`}
      onClick={() => onChange(String(option.days))}
    >
      {option.days}
      {words.short}
    </button>
  );
}
