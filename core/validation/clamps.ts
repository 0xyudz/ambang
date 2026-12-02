/**
 * Parameter bounds.
 *
 * Each parameter gets its own exported function rather than one generic
 * `validate()`: the methodology page counts them, and a count is only honest if
 * every parameter really has its own guard. The six wrappers share one
 * comparison so the logic exists once.
 *
 * Bounds are passed in, never read from `config/`. `core/` must not touch disk,
 * and a function that cannot be called with explicit bounds cannot be tested at
 * a boundary.
 */

export class ClampError extends Error {
  readonly param: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;

  constructor(param: string, value: number, min: number, max: number) {
    super(`${param} must be within [${min}, ${max}], got ${formatValue(value)}`);
    this.name = "ClampError";
    this.param = param;
    this.value = value;
    this.min = min;
    this.max = max;
  }
}

/**
 * `String(NaN)` is already `"NaN"`, but `String(-0)` is `"0"`, which would hide
 * the fact that the caller passed a negative zero. Spelling it out keeps the
 * message truthful.
 */
function formatValue(value: number): string {
  if (Object.is(value, -0)) return "-0";
  return String(value);
}

/**
 * The one comparison every parameter shares.
 *
 * Non-finite input is rejected explicitly. `NaN < 1` and `NaN > 100` are both
 * false, so a naive range check lets `NaN` through and the failure surfaces much
 * later as a silently wrong number in the output.
 */
function clampNumber(param: string, value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    throw new ClampError(param, value, min, max);
  }
  if (value < min || value > max) {
    throw new ClampError(param, value, min, max);
  }
  return value;
}

export function clampWidthPct(value: number, min: number, max: number): number {
  return clampNumber("widthPct", value, min, max);
}

export function clampSize(value: number, min: number, max: number): number {
  return clampNumber("size", value, min, max);
}

export function clampLookbackDays(value: number, min: number, max: number): number {
  return clampNumber("lookbackDays", value, min, max);
}

export function clampFeeTier(value: number, min: number, max: number): number {
  return clampNumber("feeTier", value, min, max);
}

export function clampSlippage(value: number, min: number, max: number): number {
  return clampNumber("slippage", value, min, max);
}

export function clampGasUsd(value: number, min: number, max: number): number {
  return clampNumber("gasUsd", value, min, max);
}
