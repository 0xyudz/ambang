/**
 * Recorded wrapper-basis scans, read from `data/basis/` in the browser.
 *
 * ## Why a 404 is a value and not an error
 *
 * Most pools are not tokenized assets, and even among those, a scan costs several API
 * calls and only three assets were recorded. So "no scan" is `null`, and the panel says
 * the wrapper basis was not recorded rather than rendering a failure where a measurement
 * was never taken.
 *
 * A scan that exists but does not parse *is* an error, because that means the committed
 * file is wrong and a silent `null` would hide it.
 *
 * ## Why the scan is keyed by asset, not by pool
 *
 * The scan describes the asset's wrapper market — every wrapper of the same underlying —
 * so two positions in two wrappers read the same file. Which wrapper is being asked about
 * is a parameter of the question, not part of the answer.
 */
import type { WrapperBasisScan } from "../../../core/types/wrapper-basis.js";
import { isWrapperBasisScan } from "./basis-shape.js";
import { createJsonCache, fetchJsonOrAbsent } from "./json-cache.js";

const scanCache = createJsonCache<WrapperBasisScan | null>();

export function basisScanUrl(rwaId: string): string {
  return `/data/basis/${rwaId}.json`;
}

/**
 * Reads the scan for an asset, or `null` when none was recorded.
 *
 * Cached per asset so a re-render does not re-fetch the file. A rejected fetch is
 * evicted so a transient network failure can be retried.
 */
export function loadBasisScan(rwaId: string): Promise<WrapperBasisScan | null> {
  return scanCache.load(rwaId, () => fetchScan(rwaId));
}

function fetchScan(rwaId: string): Promise<WrapperBasisScan | null> {
  return fetchJsonOrAbsent<WrapperBasisScan | null>(
    basisScanUrl(rwaId),
    null,
    isWrapperBasisScan,
    "basis scan",
  );
}

/** Clears the cache. Tests use this; nothing in the app does. */
export function clearBasisScanCache(): void {
  scanCache.clear();
}
