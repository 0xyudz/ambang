/**
 * Reads `config/stock-pools.json`: the tokenized-stock lane's pool list.
 *
 * Split from `parse-stock-pools.ts` for the same reason `load-pools.ts` is split
 * from its parser: the parser is pure and testable without touching the
 * filesystem, and this file owns exactly one thing — reading and parsing one file.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ConfigError } from "./config-error.js";
import { parseStockPoolsFile } from "./parse-stock-pools.js";
import type { StockPoolsFile } from "./parse-stock-pools.js";

const STOCK_POOLS_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "stock-pools.json",
);

/** Loads the lane's list. Not cached, for the same reason `loadPoolsFile` is not. */
export function loadStockPoolsFile(): StockPoolsFile {
  let text: string;
  try {
    text = readFileSync(STOCK_POOLS_PATH, "utf8");
  } catch (error) {
    throw new ConfigError(
      `could not read ${STOCK_POOLS_PATH}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(
      `${STOCK_POOLS_PATH} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return parseStockPoolsFile(parsed);
}
