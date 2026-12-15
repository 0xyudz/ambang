/**
 * The mode banner, and the two sentences a qualitative analysis carries.
 *
 * ## Why the mode is a module and not inline JSX
 *
 * §3.4.5 requires the module to state its mode on screen, and D-12 requires a bare entry
 * to render qualitative *with a reason*. The defect this module was built to remove is
 * precise and was measured on the live page: a link naming a Planner result rendered the
 * sentence *"Opened from a Planner result for {pool} on {date}. The assumptions below are
 * the ones that result named."* above a panel headed **"Qualitative analysis"** — with no
 * assumptions panel below it at all. The page claimed to be showing a result's assumptions
 * and then showed none, because the pool was research-only and the module had degraded.
 *
 * That is the worst class of defect this product can ship: a sentence asserting evidence
 * the screen does not contain. The mode banner is therefore computed from the *analysis*
 * that was actually produced, never from the presence of a link. A link that did not lend
 * its assumptions cannot announce that it did.
 *
 * ## Why the four cases are four sentences
 *
 * Each has a different fix, so each must read differently:
 *
 *   - **result-backed** — a numerical autopsy is on screen. The banner says where it came
 *     from and that this module did not run a second simulation.
 *   - **authorised, no result handed over** — the pool *can* be simulated; the reader just
 *     needs to arrive from a Planner result. The action is "open it from a result".
 *   - **not authorised** — the pool cannot be simulated at all. The action is "read this
 *     qualitatively", because there is nothing to hand over.
 *   - **live-only** — there is no committed record, so no result exists and none can until
 *     the pool is verified. The action is not "find a link": there is no link to find.
 *
 * A single "no result" sentence would tell the third and fourth readers to go looking for a
 * result that cannot exist for this pool. That is why the fourth case is separate rather
 * than being folded into the third: "cannot be simulated" and "has not been verified yet"
 * differ in whether waiting could change the answer.
 */
import type { StrategyAutopsyData } from "./useStrategyAutopsy.js";

/** What the banner above the analysis says, and the tone it is said in. */
export type ModeBanner = {
  readonly tone: "grant" | "muted" | "warning";
  readonly text: string;
};

/**
 * The banner for a finished analysis.
 *
 * Read from `analysis.mode` — the value that decides what is actually rendered — so the
 * banner cannot claim a result the page is not showing. `request` is not consulted: a
 * request that was rejected by `analyzeStrategy` must not appear here.
 *
 * ## Why the sentences no longer begin with the mode's own name
 *
 * Each of them used to open with the heading it sat beneath — the panel is `<h2>Qualitative
 * analysis</h2>` and the paragraph under it read "Qualitative analysis. This pool cannot be
 * simulated…" — so the live page printed the same two words twice in a row, once as a title and
 * once as the first clause of the sentence explaining the title. Measured on `#/autopsy`, it was
 * the first thing a reader saw in the body. The heading already names the mode; the banner's job
 * is the reason and the action, so it now states those and nothing else.
 */
export function modeBanner(analysis: StrategyAutopsyData): ModeBanner {
  if (analysis.mode === "result-backed") {
    return {
      tone: "grant",
      text:
        "These assumptions come from the Planner result this module was opened from. The " +
        "engine, the gate and the receipt that produced them live in the Planner; this " +
        "module does not run a second simulation.",
    };
  }

  // A live-only pool is checked before the authorised branch because the two are mutually
  // exclusive by type: `live-only` carries `authorized: false`, so no ordering here can
  // make a live pool claim a result. The branch is explicit anyway, because the reader's
  // next action is different from every other unauthorised case.
  if (analysis.mode === "live-only") {
    return {
      tone: "warning",
      text:
        "This pool has live market data but no committed evidence, so Ambang has not " +
        "verified it and cannot simulate it. The assumptions below are what the market " +
        "record states; the ones a Planner run would supply are unknown, because no run " +
        "exists for an unverified pool.",
    };
  }

  if (analysis.authorized) {
    return {
      tone: "muted",
      text:
        "This pool is authorised for simulation, but no Planner result was handed to this " +
        "module, so no numerical autopsy is shown. Open Strategy Autopsy from a Planner " +
        "result to analyse that result's assumptions.",
    };
  }

  return {
    tone: "warning",
    text:
      "This pool cannot be simulated, so Strategy Autopsy explains the assumptions and " +
      "trade-offs qualitatively. No numerical simulation result is available for it.",
  };
}

/**
 * What to say about a link that named a result this module could not use.
 *
 * Three causes, all of which leave the page without a numerical autopsy and none of which
 * may be reported as "opened from a result":
 *
 *   - the link named a **different pool** than the one on screen, so its assumptions
 *     belong to another pool and must not be lent (`requestForRow` returns `null`);
 *   - the link named **this pool**, but the pool is not authorised, so there is no result
 *     to autopsy;
 *   - the link named **this pool**, which is live-only, so no committed record exists for
 *     a result to have been produced from.
 *
 * The last case is separated because the second sentence would be wrong for it: a
 * live-only pool is not "a pool that cannot be simulated", it is a pool whose simulation
 * has never been authorised. Telling a reader the first when the second is true invites
 * them to stop trying; telling them the second tells them what would change it.
 *
 * ## Why the address is shortened
 *
 * These sentences printed the full 44-character base58 address in running prose, which on a
 * 1440px screen pushed the sentence to three lines and on a phone broke it across six with a
 * mid-address line break. The address is still the identifier — it is just abbreviated to the
 * form the rest of the product uses for prose (`3ucNos4N…sUxv`), and the full value stays on
 * the identity row above, where it is copyable.
 */
export function linkNotice(
  linkPool: string | null,
  analysis: StrategyAutopsyData,
): string | null {
  if (linkPool === null) return null;
  if (analysis.mode === "result-backed") return null;

  const pool = shortAddress(linkPool);

  if (analysis.mode === "live-only") {
    return (
      `This link named a Planner result for ${pool}, but this pool has no committed ` +
      "evidence, so no result could have been produced for it. The assumptions below come " +
      "from the live market record, not from that link."
    );
  }

  if (analysis.authorized) {
    return (
      `This link named a Planner result for ${pool}, but the assumptions it carries ` +
      "were not applied here. Strategy Autopsy only lends a result's assumptions to the " +
      "pool that result was produced for."
    );
  }

  return (
    `This link named a Planner result for ${pool}, but that pool cannot be simulated, ` +
    "so there is no numerical result to autopsy. The analysis below is qualitative."
  );
}

/**
 * A pool address in running prose: the first eight and last four characters.
 *
 * The same abbreviation `CopyableAddress` and the pool cards use. A full base58 address has no
 * break opportunity, so putting one in a sentence is the same defect the `.ui-page-head__lede`
 * comment describes — measured at 429px of overflow inside a 390px viewport before that rule
 * existed.
 */
function shortAddress(address: string): string {
  return address.length <= 14 ? address : `${address.slice(0, 8)}…${address.slice(-4)}`;
}
