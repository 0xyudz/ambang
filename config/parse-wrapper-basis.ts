/**
 * The `wrapperBasis` section of `config/config.json`.
 *
 * ## Why the floor is required to be positive
 *
 * A floor of zero would silently readmit every wrapper the feature exists to
 * exclude: a price from a market with no volume is not a quote, and the whole
 * spread would then be set by the least traded row. Zero is not "no filter", it is
 * "filter disabled", and disabling a filter by typo is the failure mode this check
 * removes.
 *
 * There is no upper bound. A floor above every observed volume is a legitimate
 * configuration — it makes the feature report that nothing qualified, which is a
 * sentence rather than an error.
 */
import type { WrapperBasisConfig } from "../core/types/config.js";
import { ConfigError } from "./config-error.js";
import { requireExactKeys, requireNumber, requireRecord } from "./parse-primitives.js";

export function parseWrapperBasis(raw: unknown): WrapperBasisConfig {
  const record = requireRecord(raw, "wrapperBasis");
  requireExactKeys(record, ["minLiquidityUsd"], "wrapperBasis");

  const minLiquidityUsd = requireNumber(record.minLiquidityUsd, "wrapperBasis.minLiquidityUsd");
  if (minLiquidityUsd <= 0) {
    throw new ConfigError(
      "wrapperBasis.minLiquidityUsd must be positive. A floor of 0 disables the filter " +
        "that keeps an untraded wrapper's price out of the comparison.",
    );
  }

  return { minLiquidityUsd };
}
