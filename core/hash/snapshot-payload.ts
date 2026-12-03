/**
 * What a snapshot's `canonicalHash` covers: the snapshot minus the hash itself.
 *
 * ## Why this is in `core/` and not in the reader
 *
 * It was in `adapters/storage/snapshot-reader.ts`, which imports `node:fs`. Every
 * caller that wanted to check a hash therefore pulled a Node built-in into its
 * import graph, and the browser cannot do that. The result page needs to prove a
 * fetched snapshot matches its own hash before simulating it, and it needs to
 * build the same `resultHash` the verifier rebuilds on a judge's machine. If the
 * definition of "what the hash covers" lived behind `node:fs`, the page would
 * have had to re-implement it — and a second definition of a hash payload is a
 * second answer to "does this data verify".
 *
 * So the definition is here, where the builder, the reader, the use cases, the
 * browser and the verifier can all reach it. There is exactly one.
 *
 * ## Why `delete` on a copy rather than rest destructuring
 *
 * The rest form needs a throwaway binding for the dropped key, which reads as an
 * unused variable and invites someone to "fix" it by keeping the field. Including
 * `canonicalHash` in its own payload would make the hash depend on itself, which
 * no file could ever satisfy.
 */
import type { Snapshot } from "../types/snapshot.js";

export function snapshotHashPayload(snapshot: Snapshot): Omit<Snapshot, "canonicalHash"> {
  const payload: Record<string, unknown> = { ...snapshot };
  delete payload.canonicalHash;
  return payload as Omit<Snapshot, "canonicalHash">;
}
