/**
 * The tokenized-stock lane: which pools are tokenized equities, and whose.
 *
 * ## Why this is a separate file from `pools.json`
 *
 * `config/pools.json` answers "which pools does the cron visit", and its entries
 * carry only an address and a label. A stock pool needs two more facts — the
 * issuer and the ticker — and adding them there would mean either an optional key
 * (which weakens the typo check that makes `"adress"` fail loudly) or a second
 * meaning for `label`.
 *
 * Keeping the lane in its own file also states the honest scope: these pools are
 * **the same product on the same model**, with one difference the product must
 * disclose. They are not a second analysis engine.
 *
 * ## What the lane can and cannot say
 *
 * Measured against the live API on 2026-12-04:
 *
 *   - `/rwas/issuers/list` returns **34 issuers**, and each `/rwas/issuers/{id}`
 *     carries `tokens[].platforms.solana`, so a stock token maps to a real Solana
 *     mint. That is how the addresses below were found.
 *   - The brief's R1 also asks for an **open-gap distribution** and a **premium
 *     against the underlying**. Neither is computable from what the API returns:
 *     the hourly OHLCV has `open` equal to the previous `close` **exactly** in
 *     4,578 of 4,578 contiguous pairs across five stock pools, so there is no gap
 *     to measure; and `/rwas/{id}/market-chart` returns 404 for both issuer ids
 *     and token ids.
 *
 * So this file records what exists, and the methodology page states the two
 * refusals rather than filling them with an estimate.
 *
 * ## Why every entry names an issuer
 *
 * Two issuers can tokenize the same ticker. Without the issuer, "TSLA" would be
 * ambiguous, and the pool address would be the only thing distinguishing two
 * instruments that a reader would reasonably assume were the same.
 */
import { ConfigError } from "./config-error.js";
import { requireExactKeys, requireRecord, requireString } from "./parse-primitives.js";

/** Base58, the alphabet Solana addresses use. */
const ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** A ticker as the issuers publish it: upper-case letters and digits. */
const SYMBOL_PATTERN = /^[A-Z0-9]{1,12}$/;

export type StockPoolTarget = {
  readonly address: string;
  readonly label: string;
  /** The issuer's id from `/rwas/issuers/list`, e.g. `backpack-securities-ecosystem`. */
  readonly issuer: string;
  /** The ticker the issuer publishes, upper-case, e.g. `MU`. */
  readonly symbol: string;
};

export type StockPoolsFile = {
  readonly pools: readonly StockPoolTarget[];
};

/**
 * Parses an already-loaded object. Exported so tests can feed bad shapes in, and
 * so the browser can validate the same JSON the cron reads without importing
 * `node:fs`.
 */
export function parseStockPoolsFile(raw: unknown): StockPoolsFile {
  const record = requireRecord(raw, "stockPools");
  requireExactKeys(record, ["pools"], "stockPools");

  if (!Array.isArray(record.pools)) {
    throw new ConfigError("stockPools.pools must be an array");
  }

  // An empty lane is legal, unlike an empty `pools.json`. The cron has other
  // pools to record, so an empty lane means the feature is switched off rather
  // than that the run does nothing.
  const seen = new Set<string>();
  const pools = record.pools.map((entry, index) => parseTarget(entry, index, seen));

  return { pools };
}

function parseTarget(entry: unknown, index: number, seen: Set<string>): StockPoolTarget {
  const where = `stockPools.pools[${index}]`;
  const record = requireRecord(entry, where);
  requireExactKeys(record, ["address", "label", "issuer", "symbol"], where);

  const address = requireString(record.address, `${where}.address`);
  if (!ADDRESS_PATTERN.test(address)) {
    throw new ConfigError(
      `${where}.address is not a base58 Solana address: ${JSON.stringify(address)}`,
    );
  }
  if (seen.has(address)) {
    throw new ConfigError(`${where}.address ${address} appears more than once`);
  }
  seen.add(address);

  const symbol = requireString(record.symbol, `${where}.symbol`);
  if (!SYMBOL_PATTERN.test(symbol)) {
    throw new ConfigError(
      `${where}.symbol must be an upper-case ticker such as "MU", got ${JSON.stringify(symbol)}. ` +
        "A lower-case symbol would render inconsistently beside the pool name.",
    );
  }

  return {
    address,
    label: requireString(record.label, `${where}.label`),
    issuer: requireString(record.issuer, `${where}.issuer`),
    symbol,
  };
}
