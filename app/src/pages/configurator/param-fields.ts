/**
 * Turning what the user typed into `SimParams`, or into the reason they cannot.
 *
 * The bounds are never retyped here. Every field is validated by calling its own
 * clamp from `core/validation/clamps.ts` with the bounds in `config/config.json`,
 * so the form and the engine cannot disagree about what is legal. Only the
 * wording is local, because `widthPct must be within [1, 100], got 0` is a
 * message for a developer, not for someone choosing a range.
 *
 * A rejected value is never corrected. Silently clamping a typed width teaches
 * the user nothing and hides the limit, which is the opposite of what this screen
 * is for.
 *
 * ## The fee field is percent on screen and a fraction in `SimParams`
 *
 * The engine wants `0.003` for 0.30%; a person types `0.3`. The conversion lives
 * in the field spec (`toEngine`) so it happens once, at the boundary, and the
 * message states the limit in the same unit the user is typing in.
 */
import { APP_CONFIG } from "../../state/app-config.js";
import {
  ClampError,
  clampFeeTier,
  clampLookbackDays,
  clampSize,
  clampWidthPct,
} from "../../../../core/validation/clamps.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdWhole } from "../../../../core/format/usd.js";
import { simulatableWidthBounds } from "./bounds-preview.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { SeriesWords } from "./sizing-subject.js";
import type { AmbangConfig, Clamp } from "../../../../core/types/config.js";
import type { PoolType } from "../../../../core/types/pool-meta.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The shipped configuration is imported from `state/app-config.ts`, which parses
 * it once. It is re-exported here because the configurator's tests and callers
 * already reach for it through this module, and the bounds below are built from it.
 */
export { APP_CONFIG };

/**
 * An internal assumed conversion fraction, not a measurement of a deposit.
 *
 * The value `0.5` is a **model assumption**, and the earlier reading of it was
 * wrong in a specific way worth recording. It was described as "a manual
 * two-token deposit swaps half the position", which treats `0.5` as a fact about
 * what a deposit does. It is not: on Orca, Raydium CLMM and PancakeSwap V3 a
 * deposit pays no pool fee at all, because the fee is charged in the swap
 * instruction and adding liquidity is not a swap. The `0.5` is a modelling choice
 * about how much conversion to *charge for*, not an observation of how much
 * conversion occurs.
 *
 * The consequence is that `0.5` is neither right nor wrong as a description of a
 * manual entry — it is a single fixed number standing in for a quantity that
 * varies with the position's token composition and the pool's current ratio. See
 * `docs/decision-package-lp-entry-exit-validity.md`. Correcting the arithmetic is
 * A24b, which is not implemented; this comment exists so the constant is not
 * mistaken for a calibrated value in the meantime.
 *
 * No screen in this build offers a zap, so this is a fixed property of the
 * product's deposit model rather than a user choice.
 */
const MANUAL_DEPOSIT_SWAPPED_FRACTION = 0.5;

export type FieldName = "size" | "widthPct" | "lookbackDays" | "feeTier";

export type FieldRead = {
  /** Engine units: a fraction for the fee tier, everything else as typed. */
  readonly value: number | null;
  readonly error: string | null;
};

type FieldSpec = {
  readonly clamp: (value: number, min: number, max: number) => number;
  readonly bounds: Clamp;
  readonly toEngine: (display: number) => number;
  readonly label: string;
  /**
   * The message for a value outside the bounds, in the unit the reader typed in.
   *
   * `words` is the series' own vocabulary and only the lookback uses it: the field counts closes,
   * and `7` of them is "7 days" on a committed file and "7 hours" on a live hourly series. The
   * committed sentence is unchanged, because `COMMITTED_WORDS.units` is `days`.
   */
  readonly message: (min: number, max: number, words: SeriesWords) => string;
};

function identity(value: number): number {
  return value;
}

/** Exported so a test can prove the bounds come from config, not from code. */
export function buildFieldSpecs(config: AmbangConfig): Readonly<Record<FieldName, FieldSpec>> {
  const { clamps } = config;

  return {
    size: {
      clamp: clampSize,
      bounds: clamps.size,
      toEngine: identity,
      label: "Position size",
      message: (min, max) =>
        `Position size must be between ${formatUsdWhole(min)} and ${formatUsdWhole(max)}.`,
    },
    widthPct: {
      clamp: clampWidthPct,
      // The configured clamp minus the one width the engine refuses. The form must
      // not offer a value that `computeBounds` throws on.
      bounds: simulatableWidthBounds(config),
      toEngine: identity,
      label: "Width",
      message: (min, max) =>
        `Width must be between ${formatPctPoints(min, 0)} and ${formatPctPoints(max, 0)}.`,
    },
    lookbackDays: {
      clamp: clampLookbackDays,
      bounds: clamps.lookbackDays,
      toEngine: identity,
      label: "Lookback",
      message: (min, max, words) =>
        `Lookback must be between ${min} and ${max} ${words.units}.`,
    },
    feeTier: {
      clamp: clampFeeTier,
      bounds: clamps.feeTier,
      toEngine: (percent) => percent / 100,
      label: "Fee tier",
      message: (min, max) =>
        `Fee tier must be between ${formatPctPoints(min * 100, 0)} and ` +
        `${formatPctPoints(max * 100, 0)}.`,
    },
  };
}

const SPECS = buildFieldSpecs(APP_CONFIG);

/**
 * The bounds of one field, for the input's own `min`/`max` attributes.
 *
 * A `<input type="number">` with no `min` lets the browser's stepper and its
 * native validation accept values the clamp rejects, so the control and the
 * message would disagree about what is legal. Reading the same spec here means
 * there is one bound, not a config bound and a hand-typed one that drifts.
 */
export function fieldBounds(name: FieldName): Clamp {
  return SPECS[name].bounds;
}

/**
 * The bounds in the unit the input renders, which is not always the unit the
 * clamp holds.
 *
 * The fee is the only field where they differ: `SimParams.feeTier` is a fraction
 * (`0.1` is 10%) and the field is labelled percent. The conversion lives here
 * rather than at the call site so a component cannot multiply by 100 in one
 * place and forget in another — and so the conversion itself is a thing a test
 * can call with a modified config.
 */
export function fieldDisplayBounds(name: FieldName): Clamp {
  const { min, max } = SPECS[name].bounds;
  if (name !== "feeTier") return { min, max };
  return { min: min * 100, max: max * 100 };
}

/**
 * One field, read once.
 *
 * The clamp is called even though the bounds are already known, because calling
 * it is what makes this the same rule the engine applies rather than a copy of
 * it. `ClampError` is the expected rejection; anything else is a bug and is
 * re-thrown instead of being shown to the user as a typo.
 *
 * `convert` is passed in rather than read from the spec so a caller holding a
 * value that is already in engine units can skip the conversion instead of
 * round-tripping through the display unit. See `readFeeFraction`.
 */
function readSpec(
  spec: FieldSpec,
  raw: string,
  convert: (typed: number) => number,
  words: SeriesWords,
): FieldRead {
  const trimmed = raw.trim();
  if (trimmed === "") return { value: null, error: `${spec.label} is required.` };

  const typed = Number(trimmed);
  if (!Number.isFinite(typed)) {
    return { value: null, error: `${spec.label} must be a number.` };
  }

  const engineValue = convert(typed);
  try {
    spec.clamp(engineValue, spec.bounds.min, spec.bounds.max);
  } catch (error) {
    if (error instanceof ClampError) {
      return {
        value: null,
        error: spec.message(spec.bounds.min, spec.bounds.max, words),
      };
    }
    throw error;
  }

  return { value: engineValue, error: null };
}

/**
 * One field read, with the series' own vocabulary for the message.
 *
 * The message is the only place a unit appears, and only the lookback has one. `words` defaults to
 * the committed vocabulary so every caller that existed before a live series could be sized keeps
 * the exact strings it had.
 */
export function readField(
  name: FieldName,
  raw: string,
  words: SeriesWords = COMMITTED_WORDS,
): FieldRead {
  const spec = SPECS[name];
  return readSpec(spec, raw, spec.toEngine, words);
}

/**
 * The fee tier read from a value that is **already a fraction**.
 *
 * `RunButton` sends `fee=0.0025` — the unit `SimParams` holds — so a link
 * reproduces the run byte for byte. Passing that to `readField("feeTier", …)`
 * would be a factor-of-100 error, not a rounding one: `readField` treats its input
 * as percent and divides by 100, so `0.0025` would come back as `0.000025`.
 *
 * There is a second, smaller hazard behind the same door. Going through percent
 * means multiplying by 100 and dividing back, and that round trip is not exact for
 * every legal tier: `String(0.0007 * 100)` is `"0.06999999999999999"`, so 0.07%
 * would return as `0.0006999999999999999`. A fee that moved in the last place
 * hashes differently, and `scripts/verify.mjs` would tell a judge that a correct
 * run did not match.
 *
 * The clamp and the message are still the field's own, so a URL cannot name a tier
 * the form would have refused, and the rejection is stated in the unit the form
 * labels it in.
 */
export function readFeeFraction(raw: string): FieldRead {
  return readSpec(SPECS.feeTier, raw, identity, COMMITTED_WORDS);
}
export type BuildParamsInput = {
  readonly values: Readonly<Record<FieldName, number | null>>;
  readonly includeCosts: boolean;
  readonly model: "cp" | "clmm";
};

/** `null` while any field is unreadable, so a partial form cannot be simulated. */
export function buildParams(input: BuildParamsInput): SimParams | null {
  const { size, widthPct, lookbackDays, feeTier } = input.values;
  if (size === null || widthPct === null || lookbackDays === null || feeTier === null) return null;

  return {
    size,
    widthPct,
    lookbackDays,
    model: input.model,
    includeCosts: input.includeCosts,
    gasUsd: APP_CONFIG.costs.gasUsd,
    swappedFraction: MANUAL_DEPOSIT_SWAPPED_FRACTION,
    feeTier,
  };
}

/**
 * The model the engine will run, chosen from the venue rather than from the user.
 *
 * The configurator has no model switch: the brief's S1 lists size, width,
 * lookback, fee tier and the cost toggle, and adding a sixth control would invite
 * a user to pick the wrong curve for their pool. `selectModel` still has the final
 * say and flags a conservative fallback for an unclassified venue.
 */
export function modelFor(poolType: PoolType): "cp" | "clmm" {
  return poolType === "clmm" ? "clmm" : "cp";
}
