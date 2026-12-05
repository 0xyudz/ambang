/**
 * Turns a parsed JSON object into a validated `AmbangConfig`.
 *
 * This file is deliberately free of `node:fs`, so the browser can run it. The
 * configurator needs the same clamps the engine enforces, and the honest way to
 * get them is to read the same file a judge reads — not to retype the numbers
 * into a component where they would drift from `config/config.json` unnoticed.
 *
 * `load-config.ts` keeps the disk access and the freezing; this keeps the rules.
 * Splitting them means the browser bundle never pulls a Node built-in, and the
 * validation is tested once for both callers.
 *
 * Unknown keys throw. A typo like `"widhtPct"` would otherwise be silently
 * ignored and the real clamp would fall back to whatever code happened to hold,
 * which is the "no hardcoded values" rule failing quietly.
 */
import type { AmbangConfig } from "../core/types/config.js";
import { requireExactKeys, requireRecord, requireString } from "./parse-primitives.js";
import {
  parseClamps,
  parseCosts,
  parseCurve,
  parseFeeTier,
  parseQuota,
  parseRolling,
  parseScore,
  parseTvlBand,
} from "./parse-sections.js";
import { parseStability } from "./parse-stability.js";
import { parseExitDependency } from "./parse-exit-dependency.js";
import { parseWrapperBasis } from "./parse-wrapper-basis.js";
import { parsePoolTypeByDex } from "./parse-pool-types.js";
import { parseSolana } from "./parse-solana.js";

/** Top-level keys the file must have, and must not exceed. */
const TOP_LEVEL_KEYS = [
  "version",
  "feeTier",
  "costs",
  "clamps",
  "score",
  "curve",
  "rolling",
  "stability",
  "exitDependency",
  "wrapperBasis",
  "tvlBand",
  "poolTypeByDex",
  "quota",
  "solana",
] as const;

export function parseConfig(raw: unknown): AmbangConfig {
  const record = requireRecord(raw, "config");
  requireExactKeys(record, TOP_LEVEL_KEYS, "config");

  return {
    version: requireString(record.version, "version"),
    feeTier: parseFeeTier(record.feeTier),
    costs: parseCosts(record.costs),
    clamps: parseClamps(record.clamps),
    score: parseScore(record.score),
    curve: parseCurve(record.curve),
    rolling: parseRolling(record.rolling),
    stability: parseStability(record.stability),
    exitDependency: parseExitDependency(record.exitDependency),
    wrapperBasis: parseWrapperBasis(record.wrapperBasis),
    tvlBand: parseTvlBand(record.tvlBand),
    poolTypeByDex: parsePoolTypeByDex(record.poolTypeByDex),
    quota: parseQuota(record.quota),
    solana: parseSolana(record.solana),
  };
}
