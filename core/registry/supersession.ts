/**
 * Following `supersededBy` to a head, and refusing a chain that never ends.
 *
 * ## Why this is a walk rather than a single field read
 *
 * Phase 3.11 M4 measured that Phase 3.10 **asserted** a cycle check and had none:
 * the reference classifier read one record, saw `supersededBy !== null`, refused,
 * and never followed the chain. A cycle was therefore unreachable — and so was
 * the real question, which is "does this chain terminate at a live head".
 *
 * The walk here is bounded by `seen`: a record revisited is a cycle, and a record
 * that is absent or malformed is a dead end. Both are refusals with their own
 * reason, because a reader who sees "cycle" looks for a corrupt registry and a
 * reader who sees "missing record" looks for a deleted file.
 *
 * ## Why the hop count is returned
 *
 * A head reached after zero hops is the ordinary case; a head reached after two is
 * a chain a reviewer may want to see. Returning the count costs nothing and makes
 * the difference observable in a test rather than implied.
 */

export type SupersessionWalk =
  | { readonly ok: true; readonly headId: string; readonly hops: number }
  | { readonly ok: false; readonly why: "cycle" | "record-absent" | "supersededBy-malformed" };

/**
 * Walks from `startId` to the head of its supersession chain.
 *
 * `evidence` is `unknown` so a malformed section refuses rather than throws.
 */
export function supersessionHead(evidence: unknown, startId: unknown): SupersessionWalk {
  if (!isRecord(evidence)) return { ok: false, why: "record-absent" };
  if (typeof startId !== "string") return { ok: false, why: "record-absent" };

  return walk(evidence, startId);
}

function walk(evidence: Readonly<Record<string, unknown>>, startId: string): SupersessionWalk {
  const seen = new Set<string>();
  let id = startId;

  for (;;) {
    if (seen.has(id)) return { ok: false, why: "cycle" };
    seen.add(id);

    const record = evidence[id];
    if (!isRecord(record)) return { ok: false, why: "record-absent" };
    if (record.supersededBy === null) return { ok: true, headId: id, hops: seen.size - 1 };
    if (typeof record.supersededBy !== "string") return { ok: false, why: "supersededBy-malformed" };

    id = record.supersededBy;
  }
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
