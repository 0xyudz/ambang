/**
 * Intelligence: can the recorded panels and the live panels both be built for this pool?
 *
 * ## What makes this capability different from the other four
 *
 * Research reads live market data. Historical Analysis reads a committed series. Intelligence
 * is the one surface that reads **both** — its recorded panels (trading hours, exit
 * dependency, wrapper basis, coverage) come from the snapshot, and its live panels come from
 * CoinGecko. So it is the capability where "a missing input for one thing must not disable
 * another" is actually load-bearing, because both inputs are genuinely optional:
 *
 *   - A committed pool with no provider key still has every recorded panel. Trading hours,
 *     coverage and the exit scan are all computable, and the live panels are the only absence.
 *   - A live-only pool has every live panel and no recorded ones. The Intelligence page
 *     renders the live body for exactly this case.
 *
 * Both of those are `available-with-limitations`, not `insufficient-data`, because there is
 * real analysis to show in each. The capability is only insufficient when *neither* source
 * produced anything, which is the one state in which the page has nothing to render.
 *
 * ## Why a recorded-panel gap is a limitation rather than a refusal
 *
 * `series: "absent"` costs the trading-hours and run-comparison panels and nothing else. The
 * exit scan, the wrapper basis and the coverage panel do not read candles, so refusing the
 * whole capability would hide three working panels behind one missing input. Each panel
 * already says in its own words what it cannot build; this verdict's job is to say the
 * capability is available and name what is narrower than it could be.
 *
 * ## Why no classification is not a blocker
 *
 * Intelligence renders panels about a pool, not a verdict on whether it may be simulated. The
 * run panels are the one part gated by classification, and `runAccess` in the app already
 * handles that separately. So this module does not read `classification` at all: a pool
 * Ambang can research but not simulate still has a full Intelligence page.
 */
import { granted, verdict } from "./verdict-of.js";
import type { AssessmentInput, CapabilityVerdict } from "../types/capability.js";

/** The limitations a reader sees when one of the two sources is missing. */
const NO_MARKET =
  "No live market record was read, so the live panels — price, liquidity, trade activity and " +
  "the current fee tier — are absent. The recorded panels are unaffected.";
const NO_RECORDED =
  "No committed snapshot was read, so the recorded panels — trading hours, exit dependency, " +
  "wrapper basis and coverage — are absent. The live panels are unaffected.";

export function assessIntelligence(input: AssessmentInput): CapabilityVerdict {
  const hasMarket = input.market === "present";
  const hasRecorded = input.snapshot === "present" && input.series === "present";

  if (!hasMarket && !hasRecorded) return absentVerdict(input);
  if (!hasMarket) return recordedOnly(input.limitations);
  if (!hasRecorded) return marketOnly(input.limitations);

  return granted(
    "intelligence",
    "Both a live market record and a committed snapshot with a candle series were read, so " +
      "every Intelligence panel has its inputs.",
    input.limitations,
  );
}

/**
 * Neither source produced anything, so the page has nothing to render.
 *
 * The provider case is separated from the rest: a provider that could not be reached is the
 * only input where retrying helps, and it is the only one that earns `provider-unavailable`.
 * A pool that simply has no record anywhere is `insufficient-data`.
 */
function absentVerdict(input: AssessmentInput): CapabilityVerdict {
  if (input.market === "unavailable") {
    return verdict(
      "intelligence",
      "provider-unavailable",
      "The market-data provider could not be reached and no committed snapshot was read, so no " +
        "Intelligence panel has an input. This is a moment to retry, not a finding about the pool.",
    );
  }

  return verdict(
    "intelligence",
    "insufficient-data",
    "Neither a live market record nor a committed snapshot was read for this pool, so no " +
      "Intelligence panel has an input.",
  );
}

/** The committed panels only: a real page, with the live half named as absent. */
function recordedOnly(extra: readonly string[]): CapabilityVerdict {
  return granted(
    "intelligence",
    "A committed snapshot was read, so the recorded Intelligence panels can be built. The live " +
      "panels have no input.",
    [NO_MARKET, ...extra],
  );
}

/** The live panels only: the live-only pool the Intelligence page already renders for. */
function marketOnly(extra: readonly string[]): CapabilityVerdict {
  return granted(
    "intelligence",
    "A live market record was read, so the live Intelligence panels can be built. The recorded " +
      "panels have no input.",
    [NO_RECORDED, ...extra],
  );
}
