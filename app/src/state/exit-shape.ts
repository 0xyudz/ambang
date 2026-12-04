/**
 * Shape check for a recorded exit scan.
 *
 * The store's promise is "a file that is not a scan is rejected, not rendered", and a
 * check that only looked at `routes` would not keep it: a file with routes but no
 * `stableMints` would reach the classifier with an empty rule set, classify every
 * route as volatile, and report `no-stable-route` — a plausible-looking finding that
 * is really a broken file.
 *
 * The check is shallow on purpose. It verifies the fields the engine reads, so an
 * accepted file cannot throw while being classified. It is not a second validator:
 * the recording script owns what a good scan is.
 */
import type { ExitScan } from "../../../core/types/exit-dependency.js";

export function isExitScan(value: unknown): value is ExitScan {
  if (!isRecord(value)) return false;
  if (!isMintTable(value.stableMints)) return false;
  if (!Array.isArray(value.routes) || !value.routes.every(isRoute)) return false;
  if (!Array.isArray(value.skipped) || !value.skipped.every((row) => typeof row === "string")) {
    return false;
  }

  const checks: readonly boolean[] = [
    value.schemaVersion === 1,
    typeof value.network === "string",
    typeof value.tokenMint === "string",
    value.tokenSymbol === null || typeof value.tokenSymbol === "string",
    typeof value.fetchedAt === "string",
    typeof value.truncated === "boolean",
  ];

  return checks.every(Boolean);
}

/** The stable lookup table: mint -> symbol, both non-empty strings. */
function isMintTable(value: unknown): boolean {
  if (!isRecord(value)) return false;

  return Object.entries(value).every(
    ([mint, symbol]) => mint !== "" && typeof symbol === "string" && symbol !== "",
  );
}

/**
 * One route.
 *
 * `reserveUsd` is allowed to be zero here — a pool can legitimately report a zero
 * reserve — but not negative or non-finite, because either would corrupt the sum
 * silently rather than being visibly wrong.
 */
function isRoute(value: unknown): boolean {
  if (!isRecord(value)) return false;

  const checks: readonly boolean[] = [
    typeof value.poolAddress === "string" && value.poolAddress !== "",
    value.dex === null || typeof value.dex === "string",
    typeof value.poolName === "string",
    isReserve(value.reserveUsd),
    typeof value.baseMint === "string" && value.baseMint !== "",
    typeof value.quoteMint === "string" && value.quoteMint !== "",
    value.baseSymbol === null || typeof value.baseSymbol === "string",
    value.quoteSymbol === null || typeof value.quoteSymbol === "string",
  ];

  return checks.every(Boolean);
}

function isReserve(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
