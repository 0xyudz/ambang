/**
 * A depth-based slippage **estimate**.
 *
 * ```
 * raw = coefficient * sizeUsd / reserveInUsd
 * pct = min(raw, cap)
 * ```
 *
 * ## This is not a quote
 *
 * The name says estimate and so does every label in the UI. The constant-product
 * impact approximation is the right order of magnitude for a shallow pool and the
 * wrong shape for anything else: real pools have concentrated liquidity, routing,
 * and a fee tier that changes with the route. The coefficient is calibrated from
 * config rather than measured, and session 19 may add a read-only Jupiter quote
 * and publish the error rate between the two — until then, this number is an
 * assumption and is presented as one.
 *
 * The distinction matters for what the product claims. A quote can be compared
 * against execution; an estimate can only be labelled. Every place this value
 * reaches the screen says "estimasi slippage", never "slippage".
 *
 * ## Why the cap is visible in the return value
 *
 * When `raw` exceeds `cap`, the returned number equals `cap` exactly. That is
 * detectable by the caller (`slippagePct === cap`), which is how the UI knows to
 * say the estimate was clamped rather than to present a saturated figure as if it
 * were computed. A cap that silently hid itself would turn "this trade is too
 * large for the pool" into "this trade costs 5%", which is a different claim.
 */
export type SlippageInput = {
  readonly sizeUsd: number;
  readonly reserveInUsd: number;
  readonly coefficient: number;
  readonly cap: number;
};

export function estimateSlippage(input: SlippageInput): number {
  assertInput(input);

  const raw = (input.coefficient * input.sizeUsd) / input.reserveInUsd;
  return Math.min(raw, input.cap);
}

function assertInput(input: SlippageInput): void {
  // Table-driven for the same reason as `swap-cost.ts`: four independent range
  // checks written as four `if`s exceed the complexity limit, and the limit is
  // right — it is what keeps this file readable.
  const fields: readonly (readonly [string, number, boolean])[] = [
    ["sizeUsd", input.sizeUsd, input.sizeUsd > 0],
    ["reserveInUsd", input.reserveInUsd, input.reserveInUsd > 0],
    ["coefficient", input.coefficient, input.coefficient >= 0],
    ["cap", input.cap, input.cap >= 0],
  ];

  for (const [name, value, inRange] of fields) {
    if (!Number.isFinite(value) || !inRange) {
      throw new RangeError(
        `estimateSlippage: ${name} must be a finite number in range, got ${String(value)}.`,
      );
    }
  }
}
