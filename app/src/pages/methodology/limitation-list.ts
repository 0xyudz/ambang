/**
 * The honest list: what this product cannot tell you, and what that costs you.
 *
 * ## Why each item names a consequence
 *
 * "TVL history is unavailable" is a fact about an API. "So the fee is a band, not a
 * number" is what a reader has to do about it. Every item here pairs the gap with the
 * shape of the answer, because a list of gaps with no consequence reads as boilerplate
 * and gets skipped — which is the opposite of the point.
 *
 * ## Why the gate numbers are quoted exactly
 *
 * `docs/gates.md` records 0 of 12 pools with a non-null `pool_fee_percentage` across 7
 * DEXes, a best observed depth of 625 daily candles, and a typical deep SOL/USDC pool
 * at 183. Restating those loosely ("most pools", "about a year") would make the one
 * page whose job is to be checkable into the page that rounds.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { GATE_FACTS } from "./gate-facts.js";
import type { Limitation } from "./limitation-types.js";

export type { Limitation } from "./limitation-types.js";

export type LimitationInput = {
  readonly slippageCap: number;
  readonly maxLookbackDays: number;
};

export function limitations(input: LimitationInput): readonly Limitation[] {
  return [...dataLimitations(input), ...modelLimitations(input), noPrediction()];
}

/** Limits that come from what the data source provides. */
function dataLimitations(input: LimitationInput): readonly Limitation[] {
  return [tvlLimit(), feeTierLimit(), depthLimit(input)];
}

/** Limits that come from what the model assumes. */
function modelLimitations(input: LimitationInput): readonly Limitation[] {
  return [intradayLimit(), shareLimit(), slippageLimit(input)];
}

function tvlLimit(): Limitation {
  return {
    id: "no-tvl-history",
    gap: "There is no TVL history. The API returns one current reserve per pool.",
    consequence:
      "Every fee figure is a band, not a single number. The band is what halving and " +
      "doubling today's TVL would do to your share, and it is always shown.",
  };
}

function intradayLimit(): Limitation {
  return {
    id: "intraday-uniform",
    gap: "Time in range assumes the day's volume is spread evenly across its price range.",
    consequence:
      "The time-in-range figure is an estimate, and it is labelled as one wherever it " +
      "appears. A day that crossed the range in a minute still reports a partial fraction.",
  };
}

function shareLimit(): Limitation {
  return {
    id: "clmm-share",
    gap:
      "On a concentrated pool, your share is computed against total TVL, which includes " +
      "liquidity that is idle at the current price.",
    consequence:
      "The fee is conservative rather than an upper bound. The real share of active " +
      "liquidity is larger, so the fee is understated — never overstated.",
  };
}

function slippageLimit(input: LimitationInput): Limitation {
  return {
    id: "slippage-estimate",
    gap: "Slippage is a depth-based estimate, not a quote from a router.",
    consequence:
      `A large position pays more than this model says. The estimate is capped at ` +
      `${formatPctPoints(input.slippageCap * 100, 0)} of the position, and it is labelled an ` +
      `estimate everywhere it appears.`,
  };
}

function feeTierLimit(): Limitation {
  const { feePoolsSampled, feePoolsNonNull, feeDexesSampled } = GATE_FACTS;

  return {
    id: "fee-tier",
    gap:
      `No fee field exists for Solana pools: ${feePoolsNonNull} of ${feePoolsSampled} ` +
      `sampled pools across ${feeDexesSampled} DEXes reported a non-null pool_fee_percentage.`,
    consequence:
      "The fee tier is a typical tier for the venue, or one you typed, and every fee figure " +
      "names which. A few basis points of error here moves the whole result.",
  };
}

function depthLimit(input: LimitationInput): Limitation {
  return {
    id: "history-depth",
    gap:
      `Daily history is shallow: the deepest pool found holds ${GATE_FACTS.bestDepthDays} ` +
      `candles, and a deep SOL/USDC pool holds ${GATE_FACTS.typicalDepthDays}.`,
    consequence:
      `Nothing here describes a multi-year regime, and the lookback is capped at ` +
      `${input.maxLookbackDays} days. The claim is about this pool's recent behaviour.`,
  };
}

function noPrediction(): Limitation {
  return {
    id: "no-prediction",
    gap: "There is no price prediction anywhere in this product.",
    consequence:
      "Every number comes from historical candles and the position you described. A range " +
      "that survived the last 90 days is not a forecast that it survives the next 90.",
  };
}
