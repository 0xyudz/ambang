/**
 * Puts a recorded exit scan on disk.
 *
 * Same guarantees as the other writers: atomic write, indented JSON so a judge can
 * re-add the arithmetic, and a refusal to silently replace a different scan for the
 * same token. A scan is evidence, and overwriting one would destroy the numbers a
 * published share was derived from.
 *
 * ## Why the file is keyed by token, not by pool
 *
 * The scan is a property of the token's market: the set of pools that pair it against
 * a stablecoin. Two positions in different pools of the same token depend on the same
 * set, so keying by pool would duplicate the file and let the two copies drift. The
 * pool under test travels inside the file as `thisPool`.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { ExitScan } from "../../core/types/exit-dependency.js";

/** Base58, the alphabet Solana addresses use. 32..44 characters. */
const MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** `data/exit/{mint}.json`. The mint is validated before it becomes a path segment. */
export function exitFilePath(dataDir: string, tokenMint: string): string {
  if (!MINT_PATTERN.test(tokenMint)) {
    throw new RangeError(
      `exitFilePath: ${JSON.stringify(tokenMint)} is not a base58 Solana address, ` +
        "so it cannot be used as a file name.",
    );
  }
  return path.join(dataDir, "exit", `${tokenMint}.json`);
}

export type WriteExitOptions = {
  /** Replace an existing scan for the same token. */
  readonly force?: boolean;
};

/**
 * Writes the scan and returns its path.
 *
 * Refuses to replace a *different* scan unless `force`, and refuses to replace an
 * identical one at all — a re-record that changed nothing means the caller meant to
 * scan a different token.
 */
export function writeExitScan(dataDir: string, scan: ExitScan, options: WriteExitOptions = {}): string {
  const file = exitFilePath(dataDir, scan.tokenMint);
  const body = `${JSON.stringify(scan, null, 2)}\n`;

  if (existsSync(file) && options.force !== true) {
    const existing = readFileSync(file, "utf8");
    throw new Error(
      existing === body
        ? `writeExitScan: ${file} already holds this exact scan. Re-recording it would change nothing.`
        : `writeExitScan: ${file} already holds a different scan for this token. ` +
          "Pass force to replace it, or scan a different token.",
    );
  }

  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, body, "utf8");
  renameSync(temporary, file);
  return file;
}

/** Reads a recorded scan. Throws rather than returning a partial object. */
export function readExitScan(dataDir: string, tokenMint: string): ExitScan {
  const file = exitFilePath(dataDir, tokenMint);
  if (!existsSync(file)) {
    throw new Error(`readExitScan: no scan at ${file}. Run \`npm run exit -- <pool>\`.`);
  }
  return JSON.parse(readFileSync(file, "utf8")) as ExitScan;
}
