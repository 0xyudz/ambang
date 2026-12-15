/**
 * Strategy Autopsy for a pool that exists live and has no committed record.
 *
 * ## Why this is a separate module from `useStrategyAutopsy`
 *
 * The committed path answers "which of the terms in this result did the damage", and every
 * input to that answer is a committed file. A live-only pool has none of those files, so
 * almost every input is a different kind of thing: the name, the pair and the venue come
 * from the market record, and the position size, width, fee and lookback come from nowhere
 * at all — there is no Planner result, and there cannot be one until the pool is verified.
 *
 * Keeping the two in one file would mean one function whose arguments mean different
 * things depending on which are null, which is how a live pool ends up rendering a
 * committed pool's numbers.
 *
 * ## What this module is allowed to claim
 *
 * Only what the record actually carries, and it says which of the seven assumptions are
 * unknown rather than filling them with the Planner's defaults. A default would be this
 * product inventing a strategy the reader never chose and then describing it as theirs.
 *
 * ## Why the mode is `live-only` and not `qualitative`
 *
 * `qualitative` in the committed path means "there is a record and no result". This means
 * "there is no record at all, so no result could exist". A reader told the first would go
 * looking for the result link that would unlock a numerical autopsy; there is no such link
 * and there will not be one until the pool has verified evidence. The distinction is the
 * whole reason the mode exists.
 */
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { LiveAssumption, StrategyAutopsyData } from "./useStrategyAutopsy.js";
import { generateSensitivityScenarios } from "./useStrategyAutopsy.js";

/**
 * The assumptions a live-only pool can state, in the order the committed panel prints them.
 *
 * The first three come from the market record. The last four cannot come from anywhere: a
 * position size, a range width, a fee assumption and a lookback are all inputs to a Planner
 * run, and no run exists for a pool that has not been verified.
 *
 * The fee entry is the interesting one. The *record* carries a pool fee percentage, and it
 * is printed when the provider reported one — but that is the venue's fee, not the fee tier
 * a strategy would assume, and the two are not interchangeable. So the label says which one
 * it is, and the Planner's fee assumption stays unknown.
 *
 * ## Why the venue fee is usually absent, measured
 *
 * `pool_fee_percentage` is present in the provider's detail body and is `null` on every Solana
 * pool probed live (PumpSwap, Orca and Meteora alike). So "(not reported)" on this panel is a
 * finding about the provider and not a mapping defect — verified by dumping the raw
 * `attributes`, where the key exists and its value is `null`. Nothing here should be changed
 * to synthesise a fee from the venue's name.
 */
export function liveAssumptions(record: MarketPoolRecord): readonly LiveAssumption[] {
  return [
    {
      label: "Pool",
      value: record.name.present ? record.name.value : null,
      reason: record.name.present ? "" : record.name.reason,
    },
    { label: "Token pair", ...pairOf(record) },
    { label: "Mechanism", ...mechanismOf(record) },
    { label: "Position size", ...plannerInput("A position size") },
    { label: "Range width", ...plannerInput("A range width") },
    { label: "Pool fee (venue)", ...feeOf(record) },
    { label: "Lookback", ...plannerInput("A lookback window") },
  ];
}

/**
 * The one sentence the four Planner inputs share.
 *
 * Written once because it is the same fact four times: these are inputs to a run, and the
 * run is what would supply them. Four near-identical sentences would be four chances to
 * word it as though the provider had failed to report something.
 */
function plannerInput(name: string): { readonly value: null; readonly reason: string } {
  return {
    value: null,
    reason:
      `${name} is an input to a Planner run, and no run exists for a pool Ambang has not ` +
      "verified.",
  };
}

/**
 * The pair, from the two token relationships the detail read resolved.
 *
 * Symbols, not mints, because this is display text in an assumptions list — the mint is
 * what identity is verified against, and that is the Passport's job, not this panel's. When
 * either side is absent the pair is unknown rather than half-printed: "SOL / " is not a
 * pair, and a reader would read the missing half as a formatting bug.
 */
function pairOf(record: MarketPoolRecord): { readonly value: string | null; readonly reason: string } {
  if (!record.baseToken.present) return { value: null, reason: record.baseToken.reason };
  if (!record.quoteToken.present) return { value: null, reason: record.quoteToken.reason };

  const base = record.baseToken.value.symbol;
  const quote = record.quoteToken.value.symbol;

  if (base === null || quote === null) {
    return {
      value: null,
      reason: "The token resources were included but carried no symbols.",
    };
  }

  return { value: `${base} / ${quote}`, reason: "" };
}

/**
 * The mechanism, which a live record cannot identify.
 *
 * A pool's mechanism is a property of its program, and identifying it is what verification
 * does. The venue is a *hint* — `raydium-clmm` suggests a concentrated mechanism — and this
 * module will not promote a naming convention into a mechanism, because R41's whole job is
 * to refuse exactly that inference.
 */
function mechanismOf(record: MarketPoolRecord): { readonly value: null; readonly reason: string } {
  const venue = record.dex.present ? record.dex.value : "its venue";

  return {
    value: null,
    reason:
      "The mechanism is identified by verification, not by the venue's name. Knowing this " +
      `pool trades on ${venue} does not establish which mechanism it uses.`,
  };
}

/** The venue fee the record reported, or the reason it did not. */
function feeOf(record: MarketPoolRecord): { readonly value: string | null; readonly reason: string } {
  if (!record.poolFeePercentage.present) {
    return { value: null, reason: record.poolFeePercentage.reason };
  }

  return { value: `${record.poolFeePercentage.value}%`, reason: "" };
}/**
 * The analysis for a live-only pool.
 *
 * Returns `null` when there is no record to analyse, so a caller cannot render an analysis
 * of nothing. No request is consulted: a live-only pool can never be result-backed,
 * whatever link the reader arrived with, and `authorized: false` is the type's way of
 * saying so.
 */
export function analyzeLiveStrategy(
  record: MarketPoolRecord | null,
): Extract<StrategyAutopsyData, { readonly mode: "live-only" }> | null {
  if (record === null) return null;

  return {
    mode: "live-only",
    authorized: false,
    reason:
      "This pool has live market data but no committed evidence, so Ambang cannot simulate " +
      "it. The assumptions below are what the market record states; the ones that come " +
      "from a Planner run are unknown, because no run exists for an unverified pool.",
    assumptions: liveAssumptions(record),
    sensitivities: generateSensitivityScenarios(),
  };
}
