/**
 * The liquidity-events payload, verified before a surface may render it.
 *
 * ## Why the finding is a union the browser re-checks
 *
 * The three statuses mean three different things and only one of them is a list:
 * `ok` carries events, `none` says a covered pool had none in the window, and
 * `not-covered` says CoinGecko does not track this venue at all. A surface that
 * rendered the last two as an empty list would be making two claims it cannot
 * support — "this pool never changed" and "the provider had nothing to say" look
 * identical in an empty `<ul>`, and neither is what happened.
 *
 * So this verifier refuses any status it does not recognise rather than passing
 * the object through. A payload from a newer deployment carrying a fourth status
 * is a payload this build cannot label, and rendering it under the nearest
 * matching heading is exactly the conflation the status field exists to prevent.
 *
 * ## Why `dropped` is required on the `ok` branch
 *
 * The mapper drops unreadable rows and counts them. A surface that showed only the
 * readable ones would present a partial timeline as the whole one, so the count
 * travels with the events and this verifier refuses an `ok` finding without it.
 * A `null` count and a `0` count would read the same in a UI, so an absent field is
 * a refusal rather than a default.
 */
import type { LiquidityEvent, Observed } from "../../../core/types/market-data.js";
import { isObserved, isRecord, readEnvelope, refuse } from "./market-shape-primitives.js";
import type { Verified } from "./market-shape-primitives.js";

/** One pool's liquidity finding, as the bridge sends it. */
export type LiquidityPayload = {
  readonly network: string;
  readonly poolAddress: string;
  /** The venue coverage was decided on, echoed so a reader can see what was asked. */
  readonly dexId: string | null;
  readonly finding: LiquidityFinding;
};

/** The three findings a payload may carry. A failure never arrives as one. */
export type LiquidityFinding =
  | {
      readonly status: "ok";
      readonly events: Observed<readonly LiquidityEvent[]>;
      readonly dropped: number;
      readonly pages: number;
      readonly stopReason: string;
    }
  | { readonly status: "none"; readonly reason: string }
  | { readonly status: "not-covered"; readonly reason: string };

export function verifyLiquidityPayload(value: unknown): Verified<LiquidityPayload> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  const data = envelope.data;
  if (!isRecord(data)) return refuse("The liquidity payload is not an object.");

  const identity = readIdentity(data);
  if (identity === null) return refuse(identityReason(data));

  const finding = readFinding(data.finding);
  if (finding === null) return refuse("The liquidity payload carries no finding this build can render.");

  return { ok: true, origin: envelope.origin, data: { ...identity, finding } };
}

/**
 * The network and pool a finding belongs to, or `null` when either is missing.
 *
 * Both are required rather than defaulted: a panel that rendered a finding without
 * them could show one pool's liquidity history under another pool's heading, and
 * the reader would have no way to notice.
 */
function readIdentity(
  data: Record<string, unknown>,
): { readonly network: string; readonly poolAddress: string; readonly dexId: string | null } | null {
  if (typeof data.network !== "string" || data.network === "") return null;
  if (typeof data.poolAddress !== "string" || data.poolAddress === "") return null;

  return {
    network: data.network,
    poolAddress: data.poolAddress,
    dexId: typeof data.dexId === "string" && data.dexId !== "" ? data.dexId : null,
  };
}

/** Which half of the identity was missing, so the refusal names it. */
function identityReason(data: Record<string, unknown>): string {
  if (typeof data.network !== "string" || data.network === "") {
    return "The liquidity payload does not say which network it is for.";
  }

  return "The liquidity payload does not say which pool it is for.";
}

/**
 * One finding, or `null` when it is not one of the three.
 *
 * Split from the verifier so each branch is a single readable test rather than a
 * chain inside one function's complexity budget.
 */
function readFinding(value: unknown): LiquidityFinding | null {
  if (!isRecord(value)) return null;

  if (value.status === "ok") return readOk(value);
  if (value.status === "none" || value.status === "not-covered") {
    return typeof value.reason === "string" && value.reason !== ""
      ? { status: value.status, reason: value.reason }
      : null;
  }

  return null;
}

/** The `ok` branch: events that must be observed, plus the counts beside them. */
function readOk(value: Record<string, unknown>): LiquidityFinding | null {
  if (!isObserved(value.events, isEventList)) return null;
  if (typeof value.dropped !== "number" || !Number.isInteger(value.dropped)) return null;
  if (typeof value.pages !== "number" || !Number.isInteger(value.pages)) return null;
  if (typeof value.stopReason !== "string" || value.stopReason === "") return null;

  return {
    status: "ok",
    events: value.events,
    dropped: value.dropped,
    pages: value.pages,
    stopReason: value.stopReason,
  };
}

/** An array of events this build can read. */
function isEventList(value: unknown): value is readonly LiquidityEvent[] {
  return Array.isArray(value) && value.every(isEvent);
}

/**
 * One event, checked for the two fields a timeline cannot be built without.
 *
 * `kind` and `blockTimestamp` are required because they are what the series is
 * for: an event with no direction cannot be labelled an add or a remove, and one
 * with no instant cannot be placed. Every other field is optional and already
 * carries its own `absent` reason, so it is not re-checked here — the mapper is
 * what decides whether a row is readable, and this only refuses a row that lost a
 * required field in transit.
 */
function isEvent(value: unknown): value is LiquidityEvent {
  if (!isRecord(value)) return false;
  if (value.kind !== "add" && value.kind !== "remove") return false;
  if (typeof value.blockTimestamp !== "string" || value.blockTimestamp === "") return false;

  return OBSERVED_FIELDS.every((name) => isObserved(value[name], isLoose));
}

/** The optional fields, each of which must be an `Observed` of some value. */
const OBSERVED_FIELDS = [
  "txHash",
  "blockNumber",
  "txFromAddress",
  "baseTokenAddress",
  "baseTokenAmount",
  "quoteTokenAddress",
  "quoteTokenAmount",
  "volumeInUsd",
] as const;

/** Accepts any present value; the mapper already decided the type. */
function isLoose(value: unknown): value is unknown {
  return value !== undefined;
}
