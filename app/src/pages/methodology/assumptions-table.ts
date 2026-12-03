/**
 * Every assumption the product makes, with why it exists and what breaks if it is
 * wrong.
 *
 * ## Why three columns and not one list
 *
 * A list of caveats reads as boilerplate and gets skipped. The middle column is the
 * one that earns trust: it says the assumption is a consequence of what the data
 * source actually provides, not a choice made for convenience. The third column is
 * what a reader needs in order to use the number — "this could be wrong" is not
 * actionable, "the fee could be several basis points off" is.
 *
 * ## Two entries correct the brief
 *
 * `docs/brief/04-features.md` claims the fee share on a CLMM pool is an **upper**
 * bound. It is the opposite: `reserve_in_usd` includes capital that is idle at the
 * current price, so dividing by it **understates** the share. `share-of-pool.ts`
 * states the same thing, and this page must agree with the engine rather than with
 * the brief.
 *
 * The brief also names a "DEX default" fee tier. No venue here publishes one tier for
 * all pools — Raydium CLMM has four, Orca nine, PancakeSwap v3 on Solana seventeen —
 * so the wording says "a typical tier for this venue".
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { GATE_FACTS } from "./gate-facts.js";
import type { Assumption } from "./assumption-types.js";

export type { Assumption } from "./assumption-types.js";

export type AssumptionInput = {
  /** The band's factors, from config, so the wording cannot drift from the maths. */
  readonly tvlBand: { readonly lowFactor: number; readonly highFactor: number };
  /** The ceiling on the slippage estimate, as a fraction. */
  readonly slippageCap: number;
};

export function assumptions(input: AssumptionInput): readonly Assumption[] {
  return [...dataAssumptions(input), ...modelAssumptions(input)];
}

/** Assumptions forced by what the data source provides. */
function dataAssumptions(input: AssumptionInput): readonly Assumption[] {
  return [tvlAssumption(input), intradayAssumption(), feeTierAssumption(), depthAssumption()];
}

/** Assumptions the model makes about the position itself. */
function modelAssumptions(input: AssumptionInput): readonly Assumption[] {
  return [shareAssumption(), slippageAssumption(input), entryAssumption()];
}

function tvlAssumption(input: AssumptionInput): Assumption {
  return {
    id: "tvl-constant",
    assumption: "Pool TVL held steady across the whole window.",
    why: "The Coingecko API returns reserve_in_usd as one current value. There is no TVL history on Solana.",
    consequence:
      `The fee can be too high or too low, so it is reported as a band from ` +
      `${input.tvlBand.lowFactor}× to ${input.tvlBand.highFactor}× the observed TVL rather ` +
      `than as a single figure.`,
  };
}

function intradayAssumption(): Assumption {
  return {
    id: "intraday-uniform",
    assumption: "Daily volume is spread evenly across each candle's price range.",
    why: "An OHLCV row records four prices and one volume, never the order or the timing inside the day.",
    consequence:
      "Time in range is an estimate. A day that jumped straight through the range and sat " +
      "outside it still reports the fraction of its span that overlapped.",
  };
}

function feeTierAssumption(): Assumption {
  const { feePoolsSampled, feePoolsNonNull, feeDexesSampled } = GATE_FACTS;

  return {
    id: "fee-tier",
    assumption: "The fee tier comes from a typical tier for the venue, or from you.",
    why:
      `pool_fee_percentage came back null on ${feePoolsSampled - feePoolsNonNull} of ` +
      `${feePoolsSampled} sampled pools across ${feeDexesSampled} DEXes — no fee field ` +
      `exists anywhere on Solana.`,
    consequence:
      "The fee can be several basis points off. The tier is editable, and every fee figure " +
      "names where its tier came from.",
  };
}

function depthAssumption(): Assumption {
  return {
    id: "history-depth",
    assumption: "The window is limited to the history the pool actually has.",
    why:
      `The deepest Solana pool found holds ${GATE_FACTS.bestDepthDays} daily candles; a ` +
      `deep SOL/USDC pool holds ${GATE_FACTS.typicalDepthDays}.`,
    consequence:
      "Nothing here describes a multi-year regime. The claim is about the last few months " +
      "of this pool's real behaviour, and the lookback field refuses more.",
  };
}

function shareAssumption(): Assumption {
  return {
    id: "all-tvl-active",
    assumption: "Your share of the pool is size / (tvl + size).",
    why: "That is exact for a constant-product pool, where all TVL is always active.",
    consequence:
      "On a concentrated pool, reserve_in_usd includes capital idle at the current price, " +
      "so the share is understated and the fee is conservative — not an upper bound.",
  };
}

function slippageAssumption(input: AssumptionInput): Assumption {
  return {
    id: "slippage-model",
    assumption: "Slippage is estimated from pool depth, not quoted.",
    why: "A real quote needs routing and live pool state; the API exposes neither for a hypothetical position.",
    consequence:
      `Larger positions pay more than this model says, and the estimate is capped at ` +
      `${formatPctPoints(input.slippageCap * 100, 0)} of the position.`,
  };
}

/**
 * The entry-price rule.
 *
 * The most surprising decision in the engine, and the one a reader is most likely to
 * have assumed the opposite of: the range is centred on the first close of the
 * window, not on today's price. It belongs in this table because a reader who
 * assumed otherwise would read every bound on the site as wrong.
 */
function entryAssumption(): Assumption {
  return {
    id: "entry-centred",
    assumption: "The range is centred on the entry price, not on today's price.",
    why:
      "The question is whether a range is right given that you enter here, and a range " +
      "that does not contain its own entry cannot answer it.",
    consequence:
      "A range can be in profit while the price now sits outside it. Every screen shows " +
      "the entry price, the spot price and the distance between them.",
  };
}
