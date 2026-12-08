/**
 * Runtime checks for what the market bridge sends back.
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
 * ## Why the checks stop at what the UI reads
 *
 * This is the same rule as `snapshot-shape.ts`. Verifying every field of every
 * `Observed<T>` would duplicate the mapper's contract in a second place, and the
 * two would drift. What is checked is what a component dereferences: the origin
 * vocabulary, the freshness triple, the completeness triple, the address, and
 * the shape of each figure the card prints.
 *
 * ## Why `Observed` is checked and not normalised
 *
 * A payload saying `{present: false, reason: "…"}` is a *correct* answer and must
 * survive as one. Rewriting an absent value to `null` here would destroy the
 * reason, and the surface would then have to invent one — which is how a missing
 * fee becomes `0.00%`.
 */
import type {
  Completeness,
  DataOrigin,
  Freshness,
  MarketPoolRecord,
  Observed,
} from "../../../core/types/market-data.js";

/** The origins the bridge may send. `committed-snapshot` is a file, not a response. */
const ORIGINS: readonly DataOrigin[] = ["live", "cached-live", "derived"];
const FRESHNESS = ["fresh", "stale", "unknown"];
const COMPLETENESS = ["complete", "incomplete"];

/** One field's verdict, paired with the field's name so a refusal can be reported. */
type Check = readonly [boolean, string];

/** The search payload, as the bridge sends it. */
export type SearchPayload = {
  readonly records: readonly MarketPoolRecord[];
  readonly completeness: Completeness;
};

/** One verified success, or the reason the payload was refused. */
export type Verified<T> =
  | { readonly ok: true; readonly origin: "live" | "cached-live"; readonly data: T }
  | { readonly ok: false; readonly error: string };

/** A bridge error body, or a sentence describing why the body was not one. */
export function readError(value: unknown): string {
  if (!isRecord(value) || typeof value.error !== "string" || value.error === "") {
    return "The market service returned an unrecognised error.";
  }

  return value.error;
}

/** Verifies a detail payload. */
export function verifyPoolPayload(value: unknown): Verified<MarketPoolRecord> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  if (!isRecord(envelope.data)) {
    return refuse("The pool payload is not a market record.");
  }
  if (!isPoolRecord(envelope.data)) return refuse("The pool payload is missing fields.");

  return { ok: true, origin: envelope.origin, data: envelope.data };
}

/** Verifies a search payload. */
export function verifySearchPayload(value: unknown): Verified<SearchPayload> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  const data = envelope.data;
  if (!isRecord(data) || !Array.isArray(data.records)) {
    return refuse("The search payload is not a result set.");
  }
  if (!isCompleteness(data.completeness)) {
    // A result set with no verdict would be rendered as exhaustive by any UI
    // that did not think about it, so the absence is fatal rather than defaulted.
    return refuse("The search payload carries no completeness verdict.");
  }

  const records = data.records.filter(isPoolRecord);
  return { ok: true, origin: envelope.origin, data: { records, completeness: data.completeness } };
}

type Envelope = { readonly ok: true; readonly origin: "live" | "cached-live"; readonly data: unknown };

/** The `{ ok, origin, data }` wrapper, verified before its contents. */
function readEnvelope(value: unknown): Envelope | { readonly ok: false; readonly error: string } {
  if (!isRecord(value)) return refuse("The market service returned something that is not an object.");
  if (value.ok !== true) return refuse(readError(value));

  if (value.origin !== "live" && value.origin !== "cached-live") {
    return refuse("The market service returned a payload with an unrecognised origin.");
  }

  return { ok: true, origin: value.origin, data: value.data };
}

function refuse(error: string): { readonly ok: false; readonly error: string } {
  return { ok: false, error };
}

/** The fields a card dereferences. */
function isPoolRecord(value: unknown): value is MarketPoolRecord {
  if (!isRecord(value)) return false;

  const checks: readonly Check[] = [
    [typeof value.poolAddress === "string", "poolAddress"],
    [value.network === "solana", "network"],
    [ORIGINS.includes(value.origin as DataOrigin), "origin"],
    [isFreshness(value.freshness), "freshness"],
    [isCompleteness(value.completeness), "completeness"],
    [Array.isArray(value.provenance), "provenance"],
    [isObserved(value.name, isText), "name"],
    [isObserved(value.dex, isText), "dex"],
    [isObserved(value.priceUsd, isText), "priceUsd"],
    [isObserved(value.liquidityUsd, isText), "liquidityUsd"],
    [isObserved(value.volumeUsd24h, isText), "volumeUsd24h"],
    [isObserved(value.poolFeePercentage, isText), "poolFeePercentage"],
  ];

  return checks.every(([holds]) => holds);
}

/** A decimal string, which is how every figure and price crosses the wire. */
function isText(part: unknown): boolean {
  return typeof part === "string";
}

function isFreshness(value: unknown): value is Freshness {
  if (!isRecord(value)) return false;

  return (
    FRESHNESS.includes(String(value.status)) &&
    (value.ageMs === null || typeof value.ageMs === "number") &&
    (value.reason === null || typeof value.reason === "string")
  );
}

function isCompleteness(value: unknown): value is Completeness {
  if (!isRecord(value)) return false;

  return (
    COMPLETENESS.includes(String(value.status)) &&
    (value.reason === null || typeof value.reason === "string") &&
    typeof value.pages === "number"
  );
}

/** An `Observed<T>` whose present branch satisfies `holds`. */
function isObserved(value: unknown, holds: (part: unknown) => boolean): value is Observed<unknown> {
  if (!isRecord(value)) return false;
  if (value.present === true) return holds(value.value);

  return value.present === false && typeof value.reason === "string" && value.reason !== "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
