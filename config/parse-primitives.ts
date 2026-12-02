/**
 * Shape primitives shared by every config section parser.
 *
 * Each helper takes the value and a human-readable `where`, and throws a
 * message that names the exact key. A config error the reader cannot locate is
 * only marginally better than no error at all.
 */
import { ConfigError } from "./config-error.js";
import type { Clamp } from "../core/types/config.js";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function requireRecord(value: unknown, where: string): Record<string, unknown> {
  if (!isRecord(value)) throw new ConfigError(`${where} must be an object`);
  return value;
}

export function requireNumber(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ConfigError(`${where} must be a finite number, got ${JSON.stringify(value)}`);
  }
  return value;
}

export function requireString(value: unknown, where: string): string {
  if (typeof value !== "string" || value === "") {
    throw new ConfigError(`${where} must be a non-empty string, got ${JSON.stringify(value)}`);
  }
  return value;
}

/**
 * Unknown keys are an error, not a warning. This is the check that makes a typo
 * loud: `"widhtPct"` would otherwise be ignored and the real clamp would fall
 * back to whatever code happened to hold.
 */
export function requireExactKeys(
  record: Record<string, unknown>,
  expected: readonly string[],
  where: string,
): void {
  const actual = Object.keys(record);
  const unknown = actual.filter((key) => !expected.includes(key));
  if (unknown.length > 0) {
    throw new ConfigError(
      `${where} has unknown key(s): ${unknown.join(", ")}. Expected exactly: ${expected.join(", ")}`,
    );
  }
  const missing = expected.filter((key) => !(key in record));
  if (missing.length > 0) {
    throw new ConfigError(`${where} is missing key(s): ${missing.join(", ")}`);
  }
}

export function requireClamp(value: unknown, where: string): Clamp {
  const record = requireRecord(value, where);
  requireExactKeys(record, ["min", "max"], where);
  const min = requireNumber(record.min, `${where}.min`);
  const max = requireNumber(record.max, `${where}.max`);
  if (min > max) throw new ConfigError(`${where}: min (${min}) is greater than max (${max})`);
  return { min, max };
}
