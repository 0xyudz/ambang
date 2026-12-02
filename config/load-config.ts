/**
 * Reads `config/config.json`, validates it, and freezes it.
 *
 * Two decisions worth stating:
 *
 * 1. The validation itself lives in `parse-config.ts`, which has no Node import.
 *    The browser needs the same clamps the engine enforces, and duplicating them
 *    in a component would let the UI accept a value the engine rejects. One
 *    definition, two callers.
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
import { parseConfig } from "./parse-config.js";

const CONFIG_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "config.json");

function deepFreeze<T>(value: T): T {
  if (typeof value !== "object" || value === null) return value;
  for (const nested of Object.values(value)) deepFreeze(nested);
  return Object.freeze(value);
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
