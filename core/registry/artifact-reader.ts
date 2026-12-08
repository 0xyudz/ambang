/**
 * Reading an evidence artifact off a store that may be broken in six ways.
 *
 * ## Why the store is a map rather than a directory
 *
 * `classify` must be pure and must run in three places: the app, the offline
 * verifier, and a test. `core/` may not import `node:fs`, so the bytes are read
 * by an adapter and handed in as a map from artifact path to file text. This file
 * does the part that must be identical everywhere: turning that text into a value
 * or into a named reason it could not be.
 *
 * ## Why every failure is a value
 *
 * Phase 3.11 M7 measured that `artifact-missing` had been tested by pointing at a
 * missing **map key**, not a missing file, and that a real directory or a
 * zero-byte file crashed the classifier. A caller that catches broadly reads a
 * crash as "no answer". So the six failures here are distinct strings, and R13
 * carries the one that happened:
 *
 *     no-path, missing, is-a-directory, empty-file, not-json
 *
 * plus `not-an-object` for a file that parses to an array or a scalar, which is
 * not a response and cannot be checked for `request`/`response`.
 */

/**
 * A marker an adapter writes for a path that exists but is not a readable file.
 *
 * A sentinel rather than a thrown error, because the reader's contract is total:
 * a directory in the evidence folder is a fact about the repository, and the
 * classifier should refuse it by name rather than be crashed by it.
 */
export const DIRECTORY_MARKER = "DIRECTORY";

export type ArtifactRead =
  | { readonly ok: true; readonly value: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly why: string };

/**
 * The artifact at `path`, parsed, or the reason it could not be.
 *
 * `store` is `unknown` because it arrives from a caller: an absent or
 * non-object store is `missing`, not a `TypeError`.
 */
export function readArtifact(store: unknown, path: unknown): ArtifactRead {
  if (typeof path !== "string" || path === "") return failed("no-path");
  if (!isStore(store)) return failed("missing");
  if (!Object.hasOwn(store, path)) return failed("missing");

  return readEntry(store[path]);
}

function readEntry(entry: unknown): ArtifactRead {
  if (entry === DIRECTORY_MARKER) return failed("is-a-directory");
  if (entry === "") return failed("empty-file");
  if (typeof entry === "string") return parseText(entry);

  return asRecord(entry);
}

/**
 * Parsed JSON, or `not-json`.
 *
 * A file that parses to `null`, `[]` or `42` is `not-an-object`: it is valid JSON
 * and it is not an artifact, and saying "not JSON" about it would send a reader
 * looking for a syntax error that is not there.
 */
function parseText(text: string): ArtifactRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return failed("not-json");
  }

  return asRecord(parsed);
}

function asRecord(value: unknown): ArtifactRead {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return failed("not-an-object");
  }

  return { ok: true, value: value as Readonly<Record<string, unknown>> };
}

function failed(why: string): ArtifactRead {
  return { ok: false, why };
}

function isStore(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
