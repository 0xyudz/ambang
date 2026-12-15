/**
 * Runtime checks for the tape half of a token series.
 *
 * ## Why the tape is verified separately from the series
 *
 * A token series has two halves with different failure rules. The candles are the subject and
 * are refused if malformed; the tape is corroboration, and a plan without the token trades
 * endpoint yields `{present: false, reason: …}` — a correct answer that must survive verification
 * so the surface can print the sentence. Only a *malformed* tape object is refused.
 *
 * Keeping this in its own module means the series verifier checks "is there a tape and is it
 * well formed" and nothing more, and this file owns the row-level rules.
 *
 * ## Why `direction` is a closed set
 *
 * `direction` is derived by the server from `from_token_address`/`to_token_address`, never from
 * the provider's `kind`. That is a measured necessity: on the USDC tape, four of eight rows
 * labelled `buy` had USDC as the `from` side, because `kind` is relative to the *pool's* base
 * token. A payload carrying a fourth value would come from a deployment whose derivation this
 * build does not know, and rendering it under a "bought"/"sold" heading would be a guess.
 *
 * `unknown` is its own case rather than folded into a direction: a row whose addresses name
 * neither side is not evidence of either.
 *
 * ## Why `reason` may not be an empty string
 *
 * `null` means the tape was read. A sentence means it was not, and names why. An empty string
 * would be a failure that says nothing, which on screen is indistinguishable from a tape that is
 * genuinely empty — the exact conflation this field exists to prevent.
 */
import type { Observed } from "../../../core/types/market-data.js";
import { isObserved, isRecord } from "./market-shape-primitives.js";

/** One row of the cross-venue tape. */
export type TokenTradePayload = {
  readonly blockTimestamp: string;
  readonly direction: "buy" | "sell" | "unknown";
  readonly counterTokenAddress: Observed<string>;
  readonly poolAddress: Observed<string>;
  readonly poolDex: Observed<string>;
  readonly volumeUsd: Observed<string>;
  readonly isAnomalous: boolean;
};

/** The tape half: the rows, or the reason there are none, plus the window they cover. */
export type TokenTapePayload = {
  readonly trades: Observed<readonly TokenTradePayload[]>;
  readonly reason: string | null;
  readonly dropped: number;
  readonly pages: number;
  /** Why the walk stopped. `page-ceiling` means more rows exist than were returned. */
  readonly stopReason: string;
  readonly tradingPeriod: string | null;
};

const DIRECTIONS = ["buy", "sell", "unknown"] as const;

/**
 * The stop reasons this build can render.
 *
 * A closed set for the same reason `direction` is one: `page-ceiling` is the value the panel's
 * sentence turns on, so a payload from a deployment whose walk reports something else would have
 * its truncation rendered as completeness. Refusing the payload is the safe direction.
 */
const TAPE_STOPS = ["exhausted", "no-progress", "page-ceiling", "failed"] as const;

/** The tape object, or `false` when any part of it is not what the bridge promises. */
export function isTape(value: unknown): value is TokenTapePayload {
  if (!isRecord(value)) return false;

  return (
    isObserved(value.trades, isTokenTradeList) &&
    isReason(value.reason) &&
    typeof value.dropped === "number" &&
    typeof value.pages === "number" &&
    (TAPE_STOPS as readonly unknown[]).includes(value.stopReason) &&
    isNullableText(value.tradingPeriod)
  );
}

/** A sentence explaining an unread tape, or `null` for one that was read. */
function isReason(part: unknown): part is string | null {
  return part === null || (typeof part === "string" && part !== "");
}

function isNullableText(part: unknown): part is string | null {
  return part === null || typeof part === "string";
}

/** Every row checked element-wise: a row's direction and venue are both rendered. */
function isTokenTradeList(value: unknown): value is readonly TokenTradePayload[] {
  return Array.isArray(value) && value.every(isTokenTrade);
}

/**
 * One tape row.
 *
 * Written as a field table rather than a chain of `&&` because the requirement is "each of these
 * keys has this kind of value", and a table says that in a form where adding a field cannot
 * silently forget to join the chain.
 */
const ROW_FIELDS: Readonly<Record<keyof TokenTradePayload, (part: unknown) => boolean>> = {
  blockTimestamp: isText,
  direction: isDirection,
  counterTokenAddress: isObservedText,
  poolAddress: isObservedText,
  poolDex: isObservedText,
  volumeUsd: isObservedText,
  isAnomalous: isBoolean,
};

function isTokenTrade(value: unknown): value is TokenTradePayload {
  if (!isRecord(value)) return false;

  return (Object.keys(ROW_FIELDS) as (keyof TokenTradePayload)[]).every((key) =>
    ROW_FIELDS[key](value[key]),
  );
}

function isDirection(part: unknown): boolean {
  return (DIRECTIONS as readonly unknown[]).includes(part);
}

function isObservedText(part: unknown): boolean {
  return isObserved(part, isText);
}

function isText(part: unknown): part is string {
  return typeof part === "string";
}

function isBoolean(part: unknown): boolean {
  return typeof part === "boolean";
}
