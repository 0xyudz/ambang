/**
 * The three fields that describe the position itself: size, width and lookback.
 *
 * ## Why the parsed width and lookback arrive as props
 *
 * They are read once, in `InputColumn`, and passed in — not re-read here. `widthContext`
 * has to describe the same window as the bounds preview, and the only way to guarantee
 * that is for one reader to produce the number both consumers use. A second `widthPctOf`
 * call here would be harmless today and a divergence the first time one of them changed.
 *
 * ## Why the bounds come from `fieldBounds` rather than from the clamp
 *
 * The form's messages and the field's `min`/`max` have to state the same limit, and
 * `fieldBounds` is the configurator's one answer to "what may this field hold". The width
 * bound is the capped one, because a 100% half-width has no valid range.
 */
import { LookbackInput } from "./LookbackInput.js";
import { SizeInput } from "./SizeInput.js";
import { WidthInput } from "./WidthInput.js";
import { lookbackOptions } from "./bounds-preview.js";
import { fieldBounds } from "./param-fields.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import { widthContext } from "./width-context.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { SeriesWords } from "./sizing-subject.js";
import type { Candle } from "../../../../core/types/candle.js";

type PositionFieldsProps = {
  readonly form: SimulationParamsState;
  readonly candles: readonly Candle[];
  /** The pool's reserve, or `null` when the source's figure is not a usable number. */
  readonly tvlUsd: number | null;
  /** The typed half-width, already parsed by `widthPctOf`. */
  readonly width: number;
  /** The typed lookback, already parsed by `lookbackOf`. */
  readonly lookback: number;
  /** The vocabulary of the series, so no field calls hourly closes "days". */
  readonly words?: SeriesWords;
};

export function PositionFields({
  form,
  candles,
  tvlUsd,
  width,
  lookback,
  words = COMMITTED_WORDS,
}: PositionFieldsProps) {
  const set = form.setField;

  return (
    <>
      <SizeInput
        field={form.fields.size}
        onChange={(raw) => set("size", raw)}
        tvlUsd={tvlUsd}
        bounds={fieldBounds("size")}
        words={words}
      />
      <WidthInput
        field={form.fields.widthPct}
        onChange={(raw) => set("widthPct", raw)}
        context={widthContext(candles, width, lookback)}
        bounds={fieldBounds("widthPct")}
        words={words}
      />
      <LookbackInput
        field={form.fields.lookbackDays}
        onChange={(raw) => set("lookbackDays", raw)}
        options={lookbackOptions(candles.length, words)}
        availableDays={candles.length}
        bounds={fieldBounds("lookbackDays")}
        words={words}
      />
    </>
  );
}
