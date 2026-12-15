/**
 * What a live market reading says about itself, in the words Intelligence must print.
 *
 * ## Why the live branch needs its own lines module
 *
 * The committed branch reads `subject-lines.ts`, which is built from a `Snapshot` and a
 * `Capability` — neither of which a live reading has. The live branch still owes the reader
 * three facts, though: where the bytes came from (C-10), how old they are, and whether the
 * response was whole. Those are the same three facts Discover's live card states, so they are
 * worded by the same functions rather than by a second vocabulary here.
 *
 * ## Why nothing here reads a clock
 *
 * The first version of the live branch filled a missing retrieval time with
 * `new Date().toISOString()`, which printed *today* as the day the data was recorded. A page
 * that invents a retrieval date is worse than one that says it does not know: the invented
 * date looks exactly like evidence. So a missing provenance entry becomes `null`, and every
 * consumer prints the absence.
 *
 * ## Why the failure wording lives here too
 *
 * A failed live read used to render an empty page with a "Back to Discover" link: no subject,
 * no reason, no `role="alert"`. G-7 allows an alert for a failed market-data load, and the
 * reader needs both halves — which pool, and why the read failed. Keeping the sentence next to
 * the origin vocabulary means the success and failure states cannot drift apart.
 */
import {
  freshnessDetail,
  freshnessLabel,
  originDetail,
  originHeading,
  recordCompleteness,
} from "../discover/live-figures.js";
import type { MarketErrorKind } from "../../state/market-client.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { LiveCandleSeries } from "./live-coverage.js";

/** The origin, freshness and completeness of one live reading, as sentences. */
export type LiveOriginLines = {
  readonly heading: string;
  readonly detail: string;
  readonly freshnessLabel: string;
  readonly freshnessDetail: string;
  readonly completeness: string;
  /** When the response arrived, or `null` when the payload recorded no provenance. */
  readonly retrievedAt: string | null;
};

export function liveOriginLines(record: MarketPoolRecord): LiveOriginLines {
  return {
    heading: originHeading(record.origin),
    detail: originDetail(record.origin),
    freshnessLabel: freshnessLabel(record.freshness),
    freshnessDetail: freshnessDetail(record.freshness),
    completeness: recordCompleteness(record.completeness),
    retrievedAt: record.provenance[0]?.retrievedAt ?? null,
  };
}

/**
 * The calendar day the reading was retrieved, or `null`.
 *
 * `null` is a real answer and the head prints it as "unknown": a live reading with no
 * provenance entry has no retrieval date, and substituting today's date would be a fabricated
 * fact about when the data was fetched.
 */
export function retrievedDate(record: MarketPoolRecord): string | null {
  const at = record.provenance[0]?.retrievedAt;
  if (at === undefined || at === "") return null;

  const day = at.split("T")[0];
  return day === undefined || day === "" ? null : day;
}

/**
 * The hourly series as the record carries it.
 *
 * `ohlcv` absent and `ohlcv` present-but-empty are different answers about different things,
 * so they stay separate all the way to the coverage row. Collapsing them to `rows: 0` would
 * claim a series was read and found empty in the case where nothing was read at all.
 */
export function liveCandles(record: MarketPoolRecord): LiveCandleSeries {
  if (!record.ohlcv.present) return { status: "absent", reason: record.ohlcv.reason };

  return { status: "present", rows: record.ohlcv.value.length };
}

/** One sentence per failure kind, plus the bridge's own message. */
export type LiveFailure = {
  readonly headline: string;
  readonly message: string;
};

/**
 * Why the live read failed, in words that do not blame the pool.
 *
 * `unavailable` is separated because it is a fact about this build rather than about the pool:
 * a static deployment answers it for every address, and a reader who retries forever has been
 * told the wrong thing. The bridge's own sentence is kept beneath the headline so the reason is
 * never a shrug.
 */
export function liveFailure(kind: MarketErrorKind, message: string): LiveFailure {
  if (kind === "unavailable") {
    return { headline: "Live market data is not available in this build.", message };
  }
  if (kind === "invalid") {
    return { headline: "This pool address could not be read.", message };
  }
  if (kind === "network") {
    return { headline: "The live market data could not be reached.", message };
  }

  return { headline: "The live market data read failed.", message };
}
