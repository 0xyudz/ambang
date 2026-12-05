/**
 * Shape check for a recorded wrapper-basis scan.
 *
 * The store's promise is "a file that is not a scan is rejected, not rendered", and a
 * check that only looked at `quotes` would not keep it: a file with quotes but no
 * `minLiquidityUsd` would reach the engine with an undefined floor, and every comparison
 * against `undefined` is false — so every wrapper would render as excluded and the panel
 * would report "too few quotes" for an asset that had plenty. That is a plausible-looking
 * finding produced entirely by a broken file.
 *
 * The check is shallow on purpose. It verifies the fields the engine reads, so an
 * accepted file cannot throw while being classified. It is not a second validator: the
 * recording script owns what a good scan is.
 */
import type { WrapperBasisScan } from "../../../core/types/wrapper-basis.js";

export function isWrapperBasisScan(value: unknown): value is WrapperBasisScan {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.quotes) || !value.quotes.every(isQuote)) return false;
  if (!Array.isArray(value.skipped) || !value.skipped.every((row) => typeof row === "string")) {
    return false;
  }

  const checks: readonly boolean[] = [
    value.schemaVersion === 1,
    typeof value.network === "string",
    typeof value.rwaId === "string" && value.rwaId !== "",
    typeof value.rwaName === "string",
    typeof value.rwaAssetType === "string",
    typeof value.fetchedAt === "string",
    typeof value.minLiquidityUsd === "number" && Number.isFinite(value.minLiquidityUsd),
    typeof value.truncated === "boolean",
  ];

  return checks.every(Boolean);
}

/**
 * One wrapper.
 *
 * A price may be `null` — the API publishes wrappers it cannot value — but it may not
 * be negative or non-finite, because either would corrupt the spread silently rather
 * than being visibly wrong. A zero volume is allowed: it is a real measurement, and the
 * floor is what decides it does not count.
 */
function isQuote(value: unknown): boolean {
  if (!isRecord(value)) return false;

  const checks: readonly boolean[] = [
    typeof value.coinId === "string" && value.coinId !== "",
    typeof value.symbol === "string" && value.symbol !== "",
    typeof value.name === "string",
    value.issuerId === null || typeof value.issuerId === "string",
    value.issuerName === null || typeof value.issuerName === "string",
    isNullableNumber(value.priceUsd, (n) => n > 0),
    isNullableNumber(value.volumeUsd, (n) => n >= 0),
    value.mint === null || (typeof value.mint === "string" && value.mint !== ""),
  ];

  return checks.every(Boolean);
}

function isNullableNumber(value: unknown, allowed: (n: number) => boolean): boolean {
  if (value === null) return true;
  return typeof value === "number" && Number.isFinite(value) && allowed(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
