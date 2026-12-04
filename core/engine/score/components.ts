/**
 * The four parts of the position health score, each in its own function.
 *
 * ## The subject is the position, never the token
 *
 * Every input here comes from `Summary`, which is simulation output. There is no
 * token price, market cap, holder count or trade volume anywhere in the
 * signature, and that is structural rather than a promise: a function that
 * cannot see token data cannot score the token. The label that must appear next
 * to the result is *"Computed by Ambang from simulation output. Not a Coingecko
 * field."*
 *
 * ## `isMissing` is part of the contract
 *
 * A component whose input is absent must not score zero, because zero is a real
 * bad result and "unknown" is not. `isMissing` carries the difference so
 * `computePositionHealth` can mark the whole total incomplete instead of letting
 * a missing value drag it down as if the position had actually failed.
 *
 * `detail` is an English technical string, and it is the one the UI renders: the
 * surface is English throughout (see `docs/language.md`), so this module states
 * what was measured and the UI adds no second vocabulary on top.
 */

/**
 * Which of the four things a component measured.
 *
 * An `id` rather than a display label: the label is UI vocabulary and belongs to
 * the UI, but *which component this is* is a fact about the score. Without it the
 * breakdown has to pair bars to components by array position, and the only thing
 * keeping that correct would be the order of a list in another file — so a
 * reordering would silently label drawdown as time in range.
 */
export type ComponentId = "timeInRange" | "feeCoversCost" | "drawdown" | "costRatio";

/**
 * The cost/fee ratio at which `scoreCostRatio` reaches zero.
 *
 * Exported because `core/engine/diagnosis/` has to reproduce this component's
 * output from `fee` and `costs` alone in order to prove that two components are
 * measuring one quantity. A copy of the constant in the audit would let the two
 * drift apart, and the audit would then "discover" a difference that was only a
 * stale literal.
 */
export const COST_RATIO_ZERO = 0.5;

/** The impermanent loss at which `scoreDrawdown` reaches zero. */
export const DRAWDOWN_ZERO_IL = -0.5;

export type Component = {
  readonly id: ComponentId;
  readonly points: number;
  readonly max: number;
  /** What the component measured, in English. The UI owns the surface wording. */
  readonly detail: string;
  /** True when the input was absent. The total must then be reported incomplete. */
  readonly isMissing: boolean;
};

/**
 * `timeInRange` is a fraction of days, 0..1.
 *
 * `null` means the series was empty and the value is unknown. It returns zero
 * points but sets `isMissing`, so the caller does not present it as a bad
 * position — it presents it as an incomplete one.
 */
export function scoreTimeInRange(timeInRange: number | null, weight: number): Component {
  assertWeight(weight);

  if (timeInRange === null) {
    return { id: "timeInRange", points: 0, max: weight, detail: "no data", isMissing: true };
  }

  assertFinite(timeInRange, "timeInRange");
  const fraction = clamp01(timeInRange);

  return {
    id: "timeInRange",
    points: fraction * weight,
    max: weight,
    detail: `time in range ${(fraction * 100).toFixed(2)}%`,
    isMissing: false,
  };
}

/**
 * Full points once the fee covers the costs; proportional below that.
 *
 * `costs === 0` is full marks, not a divide-by-zero: there were no costs to
 * cover, so the position covered them. That is different from `fee === 0` with
 * costs present, which is genuinely zero.
 */
export function scoreFeeCoversCost(fee: number, costs: number, weight: number): Component {
  assertWeight(weight);
  assertNonNegative(fee, "fee");
  assertNonNegative(costs, "costs");

  if (costs === 0) {
    return {
      id: "feeCoversCost",
      points: weight,
      max: weight,
      detail: "no costs to cover",
      isMissing: false,
    };
  }

  if (fee >= costs) {
    return {
      id: "feeCoversCost",
      points: weight,
      max: weight,
      detail: `fee ${fee.toFixed(2)} covers costs ${costs.toFixed(2)}`,
      isMissing: false,
    };
  }

  return {
    id: "feeCoversCost",
    points: (weight * fee) / costs,
    max: weight,
    detail: `fee covers ${((fee / costs) * 100).toFixed(2)}% of costs`,
    isMissing: false,
  };
}

/**
 * The drawdown component, measured by impermanent loss.
 *
 * IL is the only loss-like quantity the simulation produces: it is the value the
 * position gave up relative to holding, and it is what "drawdown" means for an
 * LP position in this model. A positive `ilPct` means the position gained, which
 * is full marks.
 *
 * Scale: `0` -> full weight, `-0.5` or worse -> 0, linear between.
 */
export function scoreDrawdown(ilPct: number, weight: number): Component {
  assertWeight(weight);
  assertFinite(ilPct, "ilPct");

  if (ilPct >= 0) {
    return {
      id: "drawdown",
      points: weight,
      max: weight,
      detail: `no impermanent loss (${(ilPct * 100).toFixed(2)}%)`,
      isMissing: false,
    };
  }

  if (ilPct <= DRAWDOWN_ZERO_IL) {
    return {
      id: "drawdown",
      points: 0,
      max: weight,
      detail: `impermanent loss ${(ilPct * 100).toFixed(2)}%`,
      isMissing: false,
    };
  }

  return {
    id: "drawdown",
    points: weight * (1 + ilPct / -DRAWDOWN_ZERO_IL),
    max: weight,
    detail: `impermanent loss ${(ilPct * 100).toFixed(2)}%`,
    isMissing: false,
  };
}

/**
 * Cost as a fraction of fee: `0%` -> full weight, `50%` -> 0, above stays 0.
 *
 * `fee === 0` cannot be divided. When both are zero there was nothing to
 * compare, and awarding full marks for an empty comparison would be a lie. When
 * only the fee is zero the position earned nothing to pay costs from, which is a
 * real zero.
 */
export function scoreCostRatio(cost: number, fee: number, weight: number): Component {
  assertWeight(weight);
  assertNonNegative(cost, "cost");
  assertNonNegative(fee, "fee");

  if (fee === 0) {
    return {
      id: "costRatio",
      points: 0,
      max: weight,
      detail: cost === 0 ? "nothing to compare" : "no fee to compare against",
      isMissing: false,
    };
  }

  const ratio = cost / fee;

  if (ratio >= COST_RATIO_ZERO) {
    return {
      id: "costRatio",
      points: 0,
      max: weight,
      detail: `cost/fee ${(ratio * 100).toFixed(2)}%`,
      isMissing: false,
    };
  }

  return {
    id: "costRatio",
    points: weight * (1 - ratio / COST_RATIO_ZERO),
    max: weight,
    detail: `cost/fee ${(ratio * 100).toFixed(2)}%`,
    isMissing: false,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function assertWeight(weight: number): void {
  if (Number.isFinite(weight) && weight >= 0) return;

  throw new RangeError(
    `score component: weight must be a non-negative finite number, got ${String(weight)}.`,
  );
}

function assertNonNegative(value: number, name: string): void {
  if (Number.isFinite(value) && value >= 0) return;

  throw new RangeError(
    `score component: ${name} must be a non-negative finite number, got ${String(value)}.`,
  );
}

function assertFinite(value: number, name: string): void {
  if (Number.isFinite(value)) return;

  throw new RangeError(
    `score component: ${name} must be a finite number, got ${String(value)}.`,
  );
}
