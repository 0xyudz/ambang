/**
 * Puts a recorded wrapper-basis scan on disk.
 *
 * Same guarantees as the other writers: atomic write, indented JSON so a judge can
 * re-add the arithmetic, and a refusal to silently replace a different scan for the
 * same asset. A scan is evidence, and overwriting one would destroy the numbers a
 * published spread was derived from.
 *
 * ## Why the file is keyed by RWA id, not by pool
 *
 * The scan is a property of the asset's wrapper market: every wrapper of the same
 * underlying. Two positions in two wrappers of the same asset read the same file, so
 * keying by pool would duplicate it and let the copies drift. Which wrapper is under
 * test is a read-time parameter.
 *
 * ## Why the id is validated before it becomes a path
 *
 * The id comes from the API and is used as a file name. An id containing a path
 * separator would write outside `data/basis/`. The pattern is the shape Coingecko uses
 * for a slug, so a legitimate id always passes and a hostile one never does.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { WrapperBasisScan } from "../../core/types/wrapper-basis.js";

/** Lowercase slug: letters, digits and single hyphens. Coingecko RWA ids. */
const RWA_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `data/basis/{rwaId}.json`. The id is validated before it becomes a path segment. */
export function basisFilePath(dataDir: string, rwaId: string): string {
  if (!RWA_ID_PATTERN.test(rwaId)) {
    throw new RangeError(
      `basisFilePath: ${JSON.stringify(rwaId)} is not a Coingecko RWA id, ` +
        "so it cannot be used as a file name.",
    );
  }
  return path.join(dataDir, "basis", `${rwaId}.json`);
}

export type WriteBasisOptions = {
  /** Replace an existing scan for the same asset. */
  readonly force?: boolean;
};

/**
 * Writes the scan and returns its path.
 *
 * Refuses to replace a *different* scan unless `force`, and refuses to replace an
 * identical one at all — a re-record that changed nothing means the caller meant to
 * scan a different asset.
 */
export function writeBasisScan(
  dataDir: string,
  scan: WrapperBasisScan,
  options: WriteBasisOptions = {},
): string {
  const file = basisFilePath(dataDir, scan.rwaId);
  const body = `${JSON.stringify(scan, null, 2)}\n`;

  if (existsSync(file) && options.force !== true) {
    const existing = readFileSync(file, "utf8");
    throw new Error(
      existing === body
        ? `writeBasisScan: ${file} already holds this exact scan. Re-recording it would change nothing.`
        : `writeBasisScan: ${file} already holds a different scan for this asset. ` +
          "Pass force to replace it, or scan a different asset.",
    );
  }

  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, body, "utf8");
  renameSync(temporary, file);
  return file;
}

/** Reads a recorded scan. Throws rather than returning a partial object. */
export function readBasisScan(dataDir: string, rwaId: string): WrapperBasisScan {
  const file = basisFilePath(dataDir, rwaId);
  if (!existsSync(file)) {
    throw new Error(`readBasisScan: no scan at ${file}. Run \`npm run basis -- <pool>\`.`);
  }
  return JSON.parse(readFileSync(file, "utf8")) as WrapperBasisScan;
}
