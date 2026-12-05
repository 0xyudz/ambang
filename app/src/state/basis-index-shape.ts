/**
 * Shape check for the basis catalogue.
 *
 * The catalogue is the only thing that connects a pool address to an asset, so a
 * malformed row must be rejected rather than half-read: an entry with no `rwaId` would
 * make the panel request `/data/basis/undefined.json`, get a 404, and report "no basis
 * was recorded" for a pool that has one. That is a broken file disguised as a finding.
 *
 * Shallow on purpose: it verifies the fields the loader reads, not everything the
 * recording script writes. The script owns what a good catalogue is.
 */
import type { WrapperBasisIndexEntry } from "../../../core/types/wrapper-basis.js";

export function isBasisIndexEntry(value: unknown): value is WrapperBasisIndexEntry {
  if (!isRecord(value)) return false;

  const checks: readonly boolean[] = [
    typeof value.pool === "string" && value.pool !== "",
    typeof value.tokenMint === "string" && value.tokenMint !== "",
    typeof value.coinId === "string" && value.coinId !== "",
    typeof value.rwaId === "string" && value.rwaId !== "",
    typeof value.fetchedAt === "string",
  ];

  return checks.every(Boolean);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
