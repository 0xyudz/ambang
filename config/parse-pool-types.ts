/**
 * Parser for `poolTypeByDex`.
 *
 * Split from `parse-sections.ts` because that file hit the 150-line cap, and the
 * honest response to a line cap is to split the file, not to raise the cap.
 *
 * The overlap check is the reason this parser earns its own file. An id listed
 * under both `clmm` and `cp` would make `inferPoolType` depend on which branch
 * happened to run first, so every IL figure would silently depend on statement
 * order. Catching that at load time turns a subtle wrong number into a startup
 * error.
 */
import type { PoolTypeByDexConfig } from "../core/types/config.js";
import { ConfigError } from "./config-error.js";
import { requireExactKeys, requireRecord } from "./parse-primitives.js";

export function parsePoolTypeByDex(raw: unknown): PoolTypeByDexConfig {
  const record = requireRecord(raw, "poolTypeByDex");
  requireExactKeys(record, ["clmm", "cp"], "poolTypeByDex");

  const clmm = requireStringList(record.clmm, "poolTypeByDex.clmm");
  const cp = requireStringList(record.cp, "poolTypeByDex.cp");

  const overlap = clmm.filter((id) => cp.includes(id));
  if (overlap.length > 0) {
    throw new ConfigError(
      `poolTypeByDex: ${overlap.join(", ")} appears in both clmm and cp. ` +
        "A DEX has one model; listing it twice makes the mapping order-dependent.",
    );
  }

  return { clmm, cp };
}

function requireStringList(value: unknown, where: string): string[] {
  if (!Array.isArray(value)) throw new ConfigError(`${where} must be an array of DEX ids`);
  return value.map((entry, index) => {
    if (typeof entry !== "string" || entry === "") {
      throw new ConfigError(`${where}[${index}] must be a non-empty string`);
    }
    return entry;
  });
}
