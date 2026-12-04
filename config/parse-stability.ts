/**
 * The `stability` section of `config/config.json`.
 *
 * ## Why this section has its own file
 *
 * It is the only section with **list** validation, and the list rules are the ones
 * that matter: both axes are strictly ascending and unique, because the heatmap
 * draws its columns in array order and interpolates its colour scale across them. A
 * duplicate width would draw one column twice; a descending one would make the chart
 * read right-to-left while its labels still read left-to-right. Those are config
 * problems that look like rendering problems, so they are rejected here rather than
 * discovered on screen.
 *
 * Splitting it out keeps `parse-sections.ts` inside the file-size limit without
 * compressing the other parsers.
 */
import type { StabilityConfig } from "../core/types/config.js";
import { ConfigError } from "./config-error.js";
import { requireExactKeys, requireNumber, requireRecord } from "./parse-primitives.js";

export function parseStability(raw: unknown): StabilityConfig {
  const record = requireRecord(raw, "stability");
  requireExactKeys(
    record,
    ["widthsPct", "windowDays", "minWindowsPerCell", "survivalTarget"],
    "stability",
  );

  const widthsPct = requireAscendingList(record.widthsPct, "stability.widthsPct");
  const windowDays = requireAscendingList(record.windowDays, "stability.windowDays");
  const minWindowsPerCell = requireNumber(record.minWindowsPerCell, "stability.minWindowsPerCell");
  const survivalTarget = requireNumber(record.survivalTarget, "stability.survivalTarget");

  if (!Number.isInteger(minWindowsPerCell) || minWindowsPerCell < 1) {
    throw new ConfigError("stability.minWindowsPerCell must be a positive integer");
  }
  if (survivalTarget <= 0 || survivalTarget > 1) {
    throw new ConfigError("stability.survivalTarget must be in (0, 1]");
  }

  return { widthsPct, windowDays, minWindowsPerCell, survivalTarget };
}

/** A non-empty, strictly ascending list of positive numbers. */
function requireAscendingList(value: unknown, where: string): readonly number[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ConfigError(`${where} must be a non-empty array`);
  }

  const numbers = value.map((entry, index) => requireNumber(entry, `${where}[${index}]`));

  for (const [index, number] of numbers.entries()) {
    if (number <= 0) throw new ConfigError(`${where}[${index}] must be positive`);

    const previous = numbers[index - 1];
    if (previous !== undefined && number <= previous) {
      throw new ConfigError(`${where} must be strictly ascending; ${number} follows ${previous}`);
    }
  }

  return numbers;
}
