/**
 * The words a liquidity panel uses, kept out of the component so they can be tested.
 *
 * ## Why the headline is a table keyed by error kind
 *
 * The kinds are the same ones the transport already distinguishes — no API in this
 * build, a dropped connection, an upstream fault — and each wants a different sentence
 * because each has a different remedy. `unavailable` in particular is a fact about the
 * deployment and not about the pool, so a reader who sees it can stop retrying.
 *
 * ## Why the note says "in this window" and not "all events"
 *
 * The walk stops for one of three reasons: the cursor ran out (`exhausted`), a page
 * ceiling was reached, or a cursor failed to advance. Only the first justifies calling
 * the list complete. A panel that printed a count without the stop reason would be
 * claiming an exhaustiveness the read did not achieve — the same overclaim the search
 * completeness verdict exists to prevent.
 */
import type { MarketErrorKind } from "../../state/market-client.js";
import type { LiquidityFinding } from "../../state/market-client.js";

/** One sentence per failure kind, each naming what the reader can do. */
export function liquidityHeadline(kind: MarketErrorKind): string {
  if (kind === "unavailable") return "Liquidity events are not available in this build.";
  if (kind === "invalid") return "This pool's liquidity events could not be read.";
  if (kind === "network") return "The liquidity read could not be reached.";

  return "The liquidity read failed.";
}

/**
 * What the event list covers, in one sentence.
 *
 * The stop reason is the load-bearing half: `exhausted` means every event in the
 * window was read, and the other two mean more may exist. The dropped count is
 * printed when it is not zero, because a partial timeline shown as a whole one is
 * the failure mode this line exists to prevent.
 */
export function liquidityNote(finding: Extract<LiquidityFinding, { status: "ok" }>, dexId: string | null): string {
  const venue = dexId === null ? "this pool" : `${dexId} pool`;
  const count = finding.events.present ? finding.events.value.length : 0;

  const events =
    count === 1 ? "1 liquidity event" : `${String(count)} liquidity events`;

  const dropped =
    finding.dropped === 0
      ? ""
      : ` ${String(finding.dropped)} row(s) could not be read and are not shown.`;

  if (finding.stopReason === "exhausted") {
    return `${events} for this ${venue}, across ${String(finding.pages)} page(s).${dropped}`;
  }

  return (
    `${events} for this ${venue}, and more may exist: the walk stopped at ` +
    `${String(finding.pages)} page(s) without reaching the end.${dropped}`
  );
}
