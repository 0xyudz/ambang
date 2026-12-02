/**
 * Section parsers for `config/config.json`.
 *
 * One exported function per top-level section, each returning a frozen-shaped
 * piece of `AmbangConfig`. Split from `load-config.ts` because the file-level
 * limit is 150 lines and the honest response to that limit is to split the
 * file, not to raise the limit.
 *
 * Every section validates its own keys, so an error names the exact path.
 */
import type {
  ClampsConfig,
  CostsConfig,
  CurveConfig,
  FeeTierConfig,
  QuotaConfig,
  RollingConfig,
  ScoreConfig,
  TvlBandConfig,
} from "../core/types/config.js";
import { ConfigError } from "./config-error.js";
import {
  requireClamp,
  requireExactKeys,
  requireNumber,
  requireRecord,
} from "./parse-primitives.js";

const CLAMP_KEYS = ["widthPct", "size", "lookbackDays", "feeTier", "slippage", "gasUsd"] as const;
const WEIGHT_KEYS = ["timeInRange", "feeCoversCost", "drawdown", "costRatio"] as const;

export function parseFeeTier(raw: unknown): FeeTierConfig {
  const record = requireRecord(raw, "feeTier");
  requireExactKeys(record, ["dexDefaults", "min", "max"], "feeTier");

  const defaults = requireRecord(record.dexDefaults, "feeTier.dexDefaults");
  if (Object.keys(defaults).length === 0) {
    throw new ConfigError("feeTier.dexDefaults must list at least one DEX");
  }

  const dexDefaults: Record<string, number> = {};
  for (const [dex, value] of Object.entries(defaults)) {
    dexDefaults[dex] = requireNumber(value, `feeTier.dexDefaults.${dex}`);
  }

  return {
    dexDefaults,
    min: requireNumber(record.min, "feeTier.min"),
    max: requireNumber(record.max, "feeTier.max"),
  };
}

export function parseCosts(raw: unknown): CostsConfig {
  const record = requireRecord(raw, "costs");
  requireExactKeys(
    record,
    ["swapFee", "gasUsd", "slippageCoefficient", "slippageCap"],
    "costs",
  );
  return {
    swapFee: requireNumber(record.swapFee, "costs.swapFee"),
    gasUsd: requireNumber(record.gasUsd, "costs.gasUsd"),
    slippageCoefficient: requireNumber(record.slippageCoefficient, "costs.slippageCoefficient"),
    slippageCap: requireNumber(record.slippageCap, "costs.slippageCap"),
  };
}

export function parseClamps(raw: unknown): ClampsConfig {
  const record = requireRecord(raw, "clamps");
  requireExactKeys(record, CLAMP_KEYS, "clamps");
  return {
    widthPct: requireClamp(record.widthPct, "clamps.widthPct"),
    size: requireClamp(record.size, "clamps.size"),
    lookbackDays: requireClamp(record.lookbackDays, "clamps.lookbackDays"),
    feeTier: requireClamp(record.feeTier, "clamps.feeTier"),
    slippage: requireClamp(record.slippage, "clamps.slippage"),
    gasUsd: requireClamp(record.gasUsd, "clamps.gasUsd"),
  };
}

export function parseScore(raw: unknown): ScoreConfig {
  const record = requireRecord(raw, "score");
  requireExactKeys(record, ["weights", "bands"], "score");

  const weights = requireRecord(record.weights, "score.weights");
  requireExactKeys(weights, WEIGHT_KEYS, "score.weights");
  const bands = requireRecord(record.bands, "score.bands");
  requireExactKeys(bands, ["safe", "borderline"], "score.bands");

  const resolved = {
    timeInRange: requireNumber(weights.timeInRange, "score.weights.timeInRange"),
    feeCoversCost: requireNumber(weights.feeCoversCost, "score.weights.feeCoversCost"),
    drawdown: requireNumber(weights.drawdown, "score.weights.drawdown"),
    costRatio: requireNumber(weights.costRatio, "score.weights.costRatio"),
  };

  // The weights are a 100-point rubric. If they stop summing to 100 the score
  // silently changes scale, and a "70" no longer means what the README says.
  const total = WEIGHT_KEYS.reduce((sum, key) => sum + resolved[key], 0);
  if (total !== 100) {
    throw new ConfigError(`score.weights must sum to 100, got ${total}`);
  }

  return {
    weights: resolved,
    bands: {
      safe: requireNumber(bands.safe, "score.bands.safe"),
      borderline: requireNumber(bands.borderline, "score.bands.borderline"),
    },
  };
}

export function parseCurve(raw: unknown): CurveConfig {
  const record = requireRecord(raw, "curve");
  requireExactKeys(
    record,
    ["minWidthPct", "maxWidthPct", "stepPct", "plateauTolerance"],
    "curve",
  );

  const minWidthPct = requireNumber(record.minWidthPct, "curve.minWidthPct");
  const maxWidthPct = requireNumber(record.maxWidthPct, "curve.maxWidthPct");
  const stepPct = requireNumber(record.stepPct, "curve.stepPct");

  if (stepPct <= 0) throw new ConfigError("curve.stepPct must be positive");
  if (minWidthPct > maxWidthPct) {
    throw new ConfigError("curve.minWidthPct is greater than curve.maxWidthPct");
  }

  return {
    minWidthPct,
    maxWidthPct,
    stepPct,
    plateauTolerance: requireNumber(record.plateauTolerance, "curve.plateauTolerance"),
  };
}

export function parseRolling(raw: unknown): RollingConfig {
  const record = requireRecord(raw, "rolling");
  requireExactKeys(record, ["horizonDays", "minEntryDates"], "rolling");
  return {
    horizonDays: requireNumber(record.horizonDays, "rolling.horizonDays"),
    minEntryDates: requireNumber(record.minEntryDates, "rolling.minEntryDates"),
  };
}

export function parseTvlBand(raw: unknown): TvlBandConfig {
  const record = requireRecord(raw, "tvlBand");
  requireExactKeys(record, ["lowFactor", "highFactor"], "tvlBand");
  return {
    lowFactor: requireNumber(record.lowFactor, "tvlBand.lowFactor"),
    highFactor: requireNumber(record.highFactor, "tvlBand.highFactor"),
  };
}

export function parseQuota(raw: unknown): QuotaConfig {
  const record = requireRecord(raw, "quota");
  requireExactKeys(record, ["maxCallsPerRun", "requestsPerSecond"], "quota");
  return {
    maxCallsPerRun: requireNumber(record.maxCallsPerRun, "quota.maxCallsPerRun"),
    requestsPerSecond: requireNumber(record.requestsPerSecond, "quota.requestsPerSecond"),
  };
}
