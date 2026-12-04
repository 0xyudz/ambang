/**
 * Shape check for the exit-scan catalogue.
 *
 * The catalogue is the only thing that connects a pool address to a token, so a
 * malformed row must be rejected rather than half-read: an entry with no `tokenMint`
 * would make the panel request `/data/exit/undefined.json`, get a 404, and report
 * "no scan was recorded" for a pool that has one. That is a broken file disguised as
 * a finding, which is the failure mode this check exists to prevent.
 *
 * Shallow on purpose: it verifies the fields the loader reads, not everything the
 * recording script writes. The script owns what a good catalogue is.
 */
import type { ExitScanIndexEntry } from "../../../core/types/exit-dependency.js";

export function isExitIndexEntry(value: unknown): value is ExitScanIndexEntry {
  if (!isRecord(value)) return false;

  const checks: readonly boolean[] = [
    typeof value.pool === "string" && value.pool !== "",
    typeof value.tokenMint === "string" && value.tokenMint !== "",
    value.tokenSymbol === null || typeof value.tokenSymbol === "string",
    typeof value.truncated === "boolean",
    typeof value.fetchedAt === "string",
  ];

  return checks.every(Boolean);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
