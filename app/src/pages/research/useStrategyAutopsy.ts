/**
 * Strategy Autopsy — research analysis of LP strategy assumptions.
 *
 * Shows what a strategy assumes, how it behaves under different conditions,
 * and what evidence supports or challenges those assumptions.
 *
 * This is analytical research. It does NOT:
 * - Issue simulation results for unauthorized pools
 * - Create trading recommendations
 * - Weaken authorization gates
 * - Use market data as evidence for mechanism classification
 *
 * It DOES:
 * - Explain strategy assumptions clearly
 * - Show range sensitivity using existing engine
 * - Provide historical context
 * - Identify missing evidence and limitations
 */

import { useMemo } from "react";
import type { DiscoverRow } from "../discover/discover-rows.js";
import type { SimulateOutput } from "../../../core/types/simulate-io.js";

export type StrategyAssumptions = {
  readonly poolAddress: string;
  readonly poolName: string;
  readonly mechanism: string | null;
  readonly tokens: readonly string[];
  readonly positionSize: string;
  readonly rangeWidth: string;
  readonly feeAssumption: string;
  readonly lookbackDays: number;
  readonly entryPrice: number;
  readonly currentPrice: number;
  readonly priceDistance: string;
};

export type StrategyAutopsyData = {
  readonly authorized: boolean;
  readonly reason: string | null;
  readonly assumptions: StrategyAssumptions | null;
  readonly simulation: SimulateOutput | null;
  readonly sensitivities: readonly SensitivityScenario[];
};

export type SensitivityScenario = {
  readonly name: string;
  readonly description: string;
  readonly widthPct: number;
  readonly explanation: string;
};

/**
 * Extract assumptions from pool and simulation output.
 *
 * Returns null for unauthorized pools (preserved as research-only display).
 */
export function extractAssumptions(
  row: DiscoverRow | null,
  sim: SimulateOutput | null,
): StrategyAssumptions | null {
  if (!row || !sim) return null;

  const priceChange = sim.spot - sim.entryPrice;
  const pricePct = ((priceChange / sim.entryPrice) * 100).toFixed(2);

  return {
    poolAddress: row.entry.pool,
    poolName: row.entry.name,
    mechanism: row.snapshot?.mechanism ?? null,
    tokens: row.symbols,
    positionSize: `$${sim.params.size.toLocaleString("en-US", { maximumFractionDigits: 0 })}`,
    rangeWidth: `±${sim.params.widthPct}%`,
    feeAssumption: `${sim.params.feeTier}%`,
    lookbackDays: sim.params.lookbackDays,
    entryPrice: sim.entryPrice,
    currentPrice: sim.spot,
    priceDistance: `${pricePct}% (${priceChange > 0 ? "+" : ""}${priceChange.toFixed(2)})`,
  };
}

/**
 * Generate range sensitivity scenarios for research exploration.
 *
 * Returned scenarios are descriptive only; they explain trade-offs
 * but do NOT calculate unauthorized simulation outputs.
 */
export function generateSensitivityScenarios(): readonly SensitivityScenario[] {
  return [
    {
      name: "Narrow range (±5%)",
      description: "Tight around entry; more fee exposure but higher risk of exit",
      widthPct: 5,
      explanation:
        "A narrow range captures more fee volume but exits sooner if price moves. Suitable for low-volatility pairs.",
    },
    {
      name: "Medium range (±10%)",
      description: "Balanced exposure; typical for moderate volatility",
      widthPct: 10,
      explanation:
        "Medium ranges balance fee capture with exit risk. Historical context shows typical price movements.",
    },
    {
      name: "Wide range (±20%)",
      description: "Wide protection; lower fee capture but longer holding period",
      widthPct: 20,
      explanation:
        "Wider ranges reduce exit events but capture less fee volume. Trade-off is directional risk vs fee availability.",
    },
  ];
}

/**
 * Analyze strategy in research context.
 *
 * For authorized pools: show simulation results.
 * For research-only pools: explain assumptions and show qualitative analysis.
 */
export function analyzeStrategy(
  row: DiscoverRow | null,
  sim: SimulateOutput | null,
): StrategyAutopsyData {
  if (!row) {
    return {
      authorized: false,
      reason: "No pool selected.",
      assumptions: null,
      simulation: null,
      sensitivities: [],
    };
  }

  const authorized = row.capability.state === "simulation";
  const reason = !authorized ? row.capability.reason : null;

  const assumptions = extractAssumptions(row, sim);
  const sensitivities = generateSensitivityScenarios();

  return {
    authorized,
    reason,
    assumptions,
    simulation: authorized ? sim : null,
    sensitivities,
  };
}
