/**
 * Recorded exit scans, read from `data/exit/` in the browser.
 *
 * ## Why a 404 is a value and not an error
 *
 * Most tokens have no recorded scan, and that is the normal state: a scan costs
 * `maxPages` API calls and most pools were never scanned. So "no scan" is `null`, and
 * the panel says the exit route was not recorded rather than rendering a failure where
 * a measurement was never taken.
 *
 * A scan that exists but does not parse *is* an error, because that means the
 * committed file is wrong and a silent `null` would hide it.
 *
 * ## Why the scan is keyed by token, not by pool
 *
 * The scan describes the token's market — every pool pairing it against a stablecoin —
 * so two positions in different SOL pools read the same file. Which pool is being
 * asked about is a parameter of the question, not part of the answer, and keying by
 * pool would let two copies of the same market drift apart.
 */
import type { ExitScan } from "../../../core/types/exit-dependency.js";
import { isExitScan } from "./exit-shape.js";
import { createJsonCache, fetchJsonOrAbsent } from "./json-cache.js";

const scanCache = createJsonCache<ExitScan | null>();

export function exitScanUrl(tokenMint: string): string {
  return `/data/exit/${tokenMint}.json`;
}

/**
 * Reads the scan for a token, or `null` when none was recorded.
 *
 * Cached per token so a re-render does not re-fetch the file. A rejected fetch is
 * evicted so a transient network failure can be retried.
 */
export function loadExitScan(tokenMint: string): Promise<ExitScan | null> {
  return scanCache.load(tokenMint, () => fetchScan(tokenMint));
}

function fetchScan(tokenMint: string): Promise<ExitScan | null> {
  return fetchJsonOrAbsent<ExitScan | null>(
    exitScanUrl(tokenMint),
    null,
    isExitScan,
    "exit scan",
  );
}

/** Clears the cache. Tests use this; nothing in the app does. */
export function clearExitScanCache(): void {
  scanCache.clear();
}
