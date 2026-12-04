/**
 * The `exitDependency` section of `config/config.json`.
 *
 * ## Why the stable list is validated by address shape
 *
 * Every key is used as a lookup key against mints the API returns, so a typo in one
 * would silently stop matching rather than fail: the token would simply have one
 * fewer stable route and its share would come out slightly too high, which is the
 * direction that flatters the venue. Requiring base58 shape at load time turns that
 * into a startup error naming the bad key.
 *
 * ## Why `maxPages` is bounded
 *
 * The scan multiplies requests by token, and the endpoint publishes no last page.
 * A bound that is too small understates the total reserve and therefore overstates
 * the share — the same flattering direction — so the engine reports `truncated` and
 * the copy says "at most". The bound exists to make the cost predictable, not to
 * make the number exact.
 */
import type { ExitDependencyConfig } from "../core/types/config.js";
import { ConfigError } from "./config-error.js";
import { requireExactKeys, requireNumber, requireRecord, requireString } from "./parse-primitives.js";

/** Base58, the alphabet Solana addresses use. 32..44 characters. */
const MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function parseExitDependency(raw: unknown): ExitDependencyConfig {
  const record = requireRecord(raw, "exitDependency");
  requireExactKeys(record, ["stableMints", "maxPages"], "exitDependency");

  const mints = requireRecord(record.stableMints, "exitDependency.stableMints");
  const stableMints: Record<string, string> = {};

  for (const [mint, symbol] of Object.entries(mints)) {
    if (!MINT_PATTERN.test(mint)) {
      throw new ConfigError(
        `exitDependency.stableMints: ${JSON.stringify(mint)} is not a base58 mint address. ` +
          "Routes are matched by mint, never by symbol, so a malformed key would never match.",
      );
    }
    stableMints[mint] = requireString(symbol, `exitDependency.stableMints.${mint}`);
  }

  if (Object.keys(stableMints).length === 0) {
    throw new ConfigError("exitDependency.stableMints must list at least one stablecoin");
  }

  const maxPages = requireNumber(record.maxPages, "exitDependency.maxPages");
  if (!Number.isInteger(maxPages) || maxPages < 1) {
    throw new ConfigError("exitDependency.maxPages must be a positive integer");
  }

  return { stableMints, maxPages };
}
