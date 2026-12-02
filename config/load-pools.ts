/**
 * Reads `config/pools.json`: the list of pools the snapshot cron visits.
 *
 * Kept separate from `config.json` because the two change for different reasons.
 * `config.json` holds tunables that a reader of `docs/methodology.md` might
 * argue about; this file is an operational list that changes whenever someone
 * decides a pool is worth tracking. Merging them would mean editing a file of
 * scoring weights to add a pool.
 *
 * ## Why every entry needs a label
 *
 * The run summary prints one line per pool. Printing 44-character base58
 * addresses in a terminal is unreadable, and a log nobody can read is a log
 * nobody checks. The label is what makes `ok 3, failed 1` actionable — it names
 * which one failed.
 *
 * ## Why unknown keys throw
 *
 * Same reason as `config.json`: a typo like `"adress"` would otherwise produce a
 * pool with an undefined address, and the failure would surface as a confusing
 * 404 from the API instead of a message naming the typo.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { ConfigError } from "./config-error.js";
import { requireExactKeys, requireRecord, requireString } from "./parse-primitives.js";

const POOLS_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "pools.json");

/** Base58, the alphabet Solana addresses use. */
const ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type PoolTarget = {
  readonly address: string;
  readonly label: string;
};

export type PoolsFile = {
  readonly pools: readonly PoolTarget[];
};

/** Parses an already-loaded object. Exported so tests can feed bad shapes in. */
export function parsePoolsFile(raw: unknown): PoolsFile {
  const record = requireRecord(raw, "pools");
  requireExactKeys(record, ["pools"], "pools");

  if (!Array.isArray(record.pools)) {
    throw new ConfigError("pools.pools must be an array");
  }
  if (record.pools.length === 0) {
    throw new ConfigError("pools.pools is empty; a run that snapshots nothing is a silent failure");
  }

  const seen = new Set<string>();
  const pools = record.pools.map((entry, index) => parseTarget(entry, index, seen));

  return { pools };
}

function parseTarget(entry: unknown, index: number, seen: Set<string>): PoolTarget {
  const where = `pools.pools[${index}]`;
  const record = requireRecord(entry, where);
  requireExactKeys(record, ["address", "label"], where);

  const address = requireString(record.address, `${where}.address`);
  if (!ADDRESS_PATTERN.test(address)) {
    throw new ConfigError(
      `${where}.address is not a base58 Solana address: ${JSON.stringify(address)}`,
    );
  }

  // A duplicate would be fetched twice, spending quota to write one file twice
  // and producing a "ok 2, failed 0" summary for one pool. Caught here because
  // the address is the identity of the row.
  if (seen.has(address)) {
    throw new ConfigError(`${where}.address ${address} appears more than once`);
  }
  seen.add(address);

  return { address, label: requireString(record.label, `${where}.label`) };
}

/**
 * Loads the file. Not cached: the cron process is short-lived, and a cached list
 * would make an edited file appear to be ignored until the next restart.
 */
export function loadPoolsFile(): PoolsFile {
  let text: string;
  try {
    text = readFileSync(POOLS_PATH, "utf8");
  } catch (error) {
    throw new ConfigError(
      `could not read ${POOLS_PATH}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(
      `${POOLS_PATH} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return parsePoolsFile(parsed);
}
