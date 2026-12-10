/**
 * Writing captured evidence to disk, and refusing to do it twice by accident.
 *
 * ## Why the overwrite guard is `flag: "wx"`
 *
 * A check-then-write (`existsSync` then `writeFileSync`) has a window between the
 * two calls. For a tool whose whole purpose is to keep a record of what was seen at
 * one moment, that window is the difference between "we have one observation" and
 * "we have an observation someone replaced". `"wx"` makes the filesystem do the
 * check and the create as one operation, so the failure mode is an `EEXIST` rather
 * than a silent replacement.
 *
 * `"w"` is used only when the caller has said `--force`, and the caller is a human
 * who has decided the stored bytes are wrong.
 *
 * ## Why the bytes are written as-is
 *
 * `writeFileSync` with `"utf8"` writes exactly those bytes. It does not translate
 * line endings, and there is no `Set-Content` in the path, so the file a verifier
 * hashes is the file this function built. A capture tool that mangles its own
 * output would be indistinguishable from tampering.
 *
 * ## What is not here
 *
 * No directory creation policy, no naming policy, no manifest assembly. Those are
 * decisions about *what evidence means*, and they belong to the script that owns
 * the run. This module is the filesystem edge and nothing else.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** How a write ended. `exists` is a refusal, not an error. */
export type WriteOutcome =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly reason: "exists" | "io"; readonly detail: string };

export type WriteOptions = {
  /** The directory to write into. Created if absent. */
  readonly dir: string;
  /** The bare file name. Never a path: a caller cannot escape `dir`. */
  readonly name: string;
  readonly value: unknown;
  /** True only when a human has authorised replacing what is already there. */
  readonly force: boolean;
};

/**
 * Serializes `value` and writes it, refusing to replace an existing file.
 *
 * The JSON is indented because these files are meant to be read and diffed by a
 * person auditing the evidence. A single line would hash the same and be unreadable.
 */
export function writeJsonFile(options: WriteOptions): WriteOutcome {
  const filePath = path.join(options.dir, options.name);

  try {
    mkdirSync(options.dir, { recursive: true });
  } catch (error) {
    return { ok: false, reason: "io", detail: describe(error) };
  }

  return writeAt(filePath, `${JSON.stringify(options.value, null, 2)}\n`, options.force);
}

/**
 * The single write. `"wx"` is exclusive create; `"w"` is authorised replacement.
 *
 * `EEXIST` is translated into a named refusal rather than surfaced as a raw error,
 * because "the file is already there" is the expected answer on a re-run and the
 * script's summary has a column for it.
 */
function writeAt(filePath: string, text: string, force: boolean): WriteOutcome {
  try {
    writeFileSync(filePath, text, { encoding: "utf8", flag: force ? "w" : "wx" });

    return { ok: true, path: filePath };
  } catch (error) {
    if (isExistsError(error)) return { ok: false, reason: "exists", detail: filePath };

    return { ok: false, reason: "io", detail: describe(error) };
  }
}

/**
 * Reads one JSON file, or `null` when it is absent or not JSON.
 *
 * `null` covers both on purpose: a verifier run against a directory with no manifest
 * and one with a corrupt manifest both mean "there is nothing here to check", and the
 * caller reports that as an absence rather than guessing which it was.
 */
export function readJsonFile(dir: string, name: string): unknown {
  try {
    return JSON.parse(readFileSync(path.join(dir, name), "utf8")) as unknown;
  } catch {
    return null;
  }
}

/** True when `dir/name` exists. Used only to report a skip, never to gate a write. */
export function fileExists(dir: string, name: string): boolean {
  try {
    readFileSync(path.join(dir, name));
    return true;
  } catch {
    return false;
  }
}

function isExistsError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "EEXIST"
  );
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
