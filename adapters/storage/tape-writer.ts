/**
 * Puts a recorded tape on disk.
 *
 * Same three guarantees as `snapshot-writer.ts`, and for the same reasons: the
 * write is atomic, the JSON is indented so a human can check the arithmetic, and
 * replacing a different tape for the same pool and day is refused unless
 * `force`. A tape is evidence, so silently rewriting one would destroy the thing
 * a result was derived from.
 *
 * `dataDir` is the **data root** (`data/`), not the tape directory: the layout is
 * owned here so the file that names the paths is the only place it is written
 * down.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Tape } from "../../core/types/tape.js";

/** Base58, the alphabet Solana addresses use. 32..44 characters. */
const POOL_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `data/tapes/{pool}/{date}.json`.
 *
 * The pool address becomes a directory name, so it is validated as base58 before
 * it can contain a path separator, `..` or a drive letter.
 */
export function tapeFilePath(dataDir: string, pool: string, date: string): string {
  if (!POOL_PATTERN.test(pool)) {
    throw new RangeError(
      `tapeFilePath: ${JSON.stringify(pool)} is not a base58 Solana address, ` +
        "so it cannot be used as a directory name.",
    );
  }
  if (!DATE_PATTERN.test(date)) {
    throw new RangeError(`tapeFilePath: ${JSON.stringify(date)} is not a YYYY-MM-DD date.`);
  }
  return path.join(dataDir, "tapes", pool, `${date}.json`);
}

export type WriteTapeOptions = {
  /** Replace an existing tape for the same pool and day. */
  readonly force?: boolean;
};

/**
 * Writes the tape and returns its path.
 *
 * Refuses to replace a *different* tape unless `force`, and refuses to replace an
 * identical one at all — a re-record that changed nothing is a sign the caller
 * meant to record a different day.
 */
export function writeTape(dataDir: string, tape: Tape, options: WriteTapeOptions = {}): string {
  const file = tapeFilePath(dataDir, tape.pool, tape.date);
  const body = `${JSON.stringify(tape, null, 2)}\n`;

  if (existsSync(file) && options.force !== true) {
    const existing = readFileSync(file, "utf8");
    throw new Error(
      existing === body
        ? `writeTape: ${file} already holds this exact tape. Re-recording it would change nothing.`
        : `writeTape: ${file} already holds a different tape for this pool and day. ` +
          "Pass force to replace it, or record a different day.",
    );
  }

  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, body, "utf8");
  renameSync(temporary, file);
  return file;
}

/** Reads a recorded tape. Throws rather than returning a partial object. */
export function readTape(dataDir: string, pool: string, date: string): Tape {
  const file = tapeFilePath(dataDir, pool, date);
  if (!existsSync(file)) {
    throw new Error(`readTape: no tape at ${file}. Run \`npm run tape -- ${pool} ${date}\`.`);
  }
  return JSON.parse(readFileSync(file, "utf8")) as Tape;
}
