/**
 * Runtime checks for what the market bridge sends back: pools, search, feeds.
 *
 * ## Why the browser cannot trust the type
 *
 * `MarketPoolRecord` is a compile-time claim. The browser receives JSON from a
 * network boundary, and a `fetch` result cast to that type is a promise nothing
 * checked. If a field were renamed, dropped by a proxy, or served by an older
 * deployment, a cast would let the UI read `undefined` and render it — and a
 * record whose `freshness` is missing is a record that would print `—` for the
 * one fact that decides whether its numbers may be called live.
 *
 * So the envelope is verified here before any component sees it. A payload that
 * fails is rejected as a whole, with a sentence, rather than partially rendered:
 * half a record is worse than no record, because the half that survives looks
 * complete.
 *
 * ## Why the field checks live in `market-shape-primitives.ts`
 *
 * Four payloads cross this boundary and all four share an envelope, a freshness
 * triple and a completeness triple. Writing those rules once means a change to
 * what "a freshness triple" means cannot be applied to three payloads and
 * forgotten in the fourth. The history payload is in `market-history-shape.ts`
 * for the reason given there: its coverage object is a different kind of check.
 *
 * ## Why the checks stop at what the UI reads
 *
 * This is the same rule as `snapshot-shape.ts`. Verifying every field of every
 * `Observed<T>` would duplicate the mapper's contract in a second place, and the
 * two would drift.
 */
import type { Completeness, MarketPoolRecord } from "../../../core/types/market-data.js";
import { isCompleteness, isPoolRecord, readEnvelope, refuse } from "./market-shape-primitives.js";
import type { Verified } from "./market-shape-primitives.js";

export { readError } from "./market-shape-primitives.js";
export type { Verified } from "./market-shape-primitives.js";
export { verifyHistoryPayload } from "./market-history-shape.js";
export type { CandleTuple, HistoryCoverage, HistoryPayload } from "./market-history-shape.js";

/** The search payload, as the bridge sends it. */
export type SearchPayload = {
  readonly records: readonly MarketPoolRecord[];
  readonly completeness: Completeness;
};

/** The discovery-feed payload, as the bridge sends it. */
export type FeedPayload = SearchPayload & {
  /** `new` or `trending`. Carried so a surface cannot label one as the other. */
  readonly kind: "new" | "trending";
  /** What the feed covers, stated by the bridge so a surface cannot paraphrase it. */
  readonly scope: string;
};

/**
 * The discovery payload: top pools or the megafilter.
 *
 * Same shape as a feed — records, a verdict, and the two facts that describe the
 * list — because the product rule is identical: a ranking of a moment must not be
 * rendered as a complete set, and a surface must not compose its own wording for
 * what the list covers.
 */
export type DiscoveryPayload = SearchPayload & {
  /** Which list this is. Carried so a surface cannot label one as the other. */
  readonly kind: "top" | "megafilter";
  /** What the list covers, stated by the bridge so a surface cannot paraphrase it. */
  readonly scope: string;
};

export function verifyPoolPayload(value: unknown): Verified<MarketPoolRecord> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  if (!isPoolRecord(envelope.data)) {
    return refuse("The pool payload is missing fields.");
  }

  return { ok: true, origin: envelope.origin, data: envelope.data };
}

export function verifySearchPayload(value: unknown): Verified<SearchPayload> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  const data = envelope.data;
  if (!isRecordWithRecords(data)) return refuse("The search payload is not a result set.");
  if (!isCompleteness(data.completeness)) {
    // A result set with no verdict would be rendered as exhaustive by any UI
    // that did not think about it, so the absence is fatal rather than defaulted.
    return refuse("The search payload carries no completeness verdict.");
  }

  return {
    ok: true,
    origin: envelope.origin,
    data: { records: data.records.filter(isPoolRecord), completeness: data.completeness },
  };
}

/**
 * The discovery-feed payload.
 *
 * Verified with the same rules as search — the records and the completeness
 * verdict mean the same things — plus `kind` and `scope`, because those are what
 * let a surface say *which* list it is showing and what that list covers. A feed
 * payload with no `kind` could be rendered as the other feed; a payload with no
 * `scope` would leave the surface to invent the 48-hour caveat, and the invented
 * one would eventually be wrong.
 */
export function verifyFeedPayload(value: unknown): Verified<FeedPayload> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  const data = envelope.data;
  if (!isRecordWithRecords(data)) return refuse("The feed payload is not a result set.");
  if (data.kind !== "new" && data.kind !== "trending") {
    return refuse("The feed payload does not say which feed it is.");
  }
  if (typeof data.scope !== "string" || data.scope === "") {
    return refuse("The feed payload does not say what the feed covers.");
  }
  if (!isCompleteness(data.completeness)) {
    return refuse("The feed payload carries no completeness verdict.");
  }

  return {
    ok: true,
    origin: envelope.origin,
    data: {
      records: data.records.filter(isPoolRecord),
      completeness: data.completeness,
      kind: data.kind,
      scope: data.scope,
    },
  };
}

/**
 * The discovery payload: top pools or filtered pools.
 *
 * Verified with the same rules as the feeds — records plus a completeness verdict,
 * plus the `kind` and `scope` that let a surface say which list it is showing and
 * what that list covers. `kind` is checked against the two the bridge serves, so a
 * payload from an older deployment that sent something else is refused rather than
 * rendered under a label nobody chose.
 */
export function verifyDiscoveryPayload(value: unknown): Verified<DiscoveryPayload> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  const data = envelope.data;
  if (!isRecordWithRecords(data)) return refuse("The discovery payload is not a result set.");
  if (data.kind !== "top" && data.kind !== "megafilter") {
    return refuse("The discovery payload does not say which list it is.");
  }
  if (typeof data.scope !== "string" || data.scope === "") {
    return refuse("The discovery payload does not say what the list covers.");
  }
  if (!isCompleteness(data.completeness)) {
    return refuse("The discovery payload carries no completeness verdict.");
  }

  return {
    ok: true,
    origin: envelope.origin,
    data: {
      records: data.records.filter(isPoolRecord),
      completeness: data.completeness,
      kind: data.kind,
      scope: data.scope,
    },
  };
}

/** Whether a value is an object carrying a `records` array. */
function isRecordWithRecords(
  value: unknown,
): value is Record<string, unknown> & { readonly records: readonly unknown[] } {
  return (
    typeof value === "object" && value !== null && "records" in value && Array.isArray(value.records)
  );
}
