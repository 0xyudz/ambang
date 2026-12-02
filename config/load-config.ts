/**
 * Reads `config/config.json`, validates it, and freezes it.
 *
 * Two decisions worth stating:
 *
 * 1. Unknown keys throw. A typo like `"widhtPct"` would otherwise be silently
 *    ignored and the real clamp would fall back to whatever code happened to
 *    hold, which is the "no hardcoded values" rule failing quietly.
 *
 * 2. The result is deeply frozen. Every layer receives the same object, so a
 *    stray mutation in one module would change behaviour everywhere. Freezing
 *    turns that into a visible throw at the point of the bug.
 *
 * This file lives in `config/`, not `core/`, so it may use `node:fs`. The
 * domain stays pure; only the boundary touches disk.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import type { AmbangConfig } from "../core/types/config.js";
import { ConfigError } from "./config-error.js";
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
import { parsePoolTypeByDex } from "./parse-pool-types.js";
import { parseSolana } from "./parse-solana.js";

const CONFIG_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "config.json");

/** Top-level keys the file must have, and must not exceed. */
const TOP_LEVEL_KEYS = [
  "version",
  "feeTier",
  "costs",
  "clamps",
  "score",
  "curve",
  "rolling",
  "tvlBand",
  "poolTypeByDex",
  "quota",
  "solana",
] as const;

function deepFreeze<T>(value: T): T {
  if (typeof value !== "object" || value === null) return value;
  for (const nested of Object.values(value)) deepFreeze(nested);
  return Object.freeze(value);
}

/** Parses an already-loaded object. Exported so tests can feed bad shapes in. */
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
    tvlBand: parseTvlBand(record.tvlBand),
    poolTypeByDex: parsePoolTypeByDex(record.poolTypeByDex),
    quota: parseQuota(record.quota),
    solana: parseSolana(record.solana),
  };
}

let cached: AmbangConfig | null = null;

/**
 * Loads and freezes the configuration. Cached after the first successful read:
 * the file cannot change under a running process without a restart, and a
 * restart is the honest way to pick up new values.
 */
export function loadConfig(): AmbangConfig {
  if (cached !== null) return cached;

  let text: string;
  try {
    text = readFileSync(CONFIG_PATH, "utf8");
  } catch (error) {
    throw new ConfigError(
      `could not read ${CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(
      `not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  cached = deepFreeze(parseConfig(parsed));
  return cached;
}

export { ConfigError };
