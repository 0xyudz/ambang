/**
 * Strategy Autopsy — research analysis of LP strategy assumptions.
 *
 * ## Why there are two modes and not one
 *
 * The question "which term of the arithmetic did the damage?" can only be answered from
 * an actual simulation result: the fee band, the IL figure, the cost terms and the
 * width all come from the engine. Without a result, the honest module is a qualitative
 * explanation of what a strategy assumes and how width trades off — which is useful, and
 * is *not* an autopsy.
 *
 * So the module has two explicit modes:
 *
 *   - **result-backed** — the page was opened from a real Planner result link
 *     (`#/research-strategy-autopsy?pool=…&date=…&size=…`). The assumptions are read from
 *     that request and the numerical autopsy is the Planner's own output.
 *   - **qualitative** — no result was handed over. The page says so, explains the
 *     trade-offs, and does not claim to have performed an autopsy.
 *
 * ## What this module will not do
 *
 * It will not invent a `SimulateOutput`, run a second simulation engine, or recalculate
 * financial figures with a separate formula. A result-backed autopsy reuses the Planner's
 * output; anything else is labelled qualitative.
 *
 * ## Why authorization is read from the canonical `CapabilityState`
 *
 * `row.capability.state` is
 * `"simulation-available" | "research-only" | "data-unavailable" | "authorization-unavailable"`.
 * The earlier code compared it to `"simulation"` and `"research"`, which never matched —
 * so even an authorized pool was reported as unauthorized.
 *
 * Only `simulation-available` authorizes. An unobtained decision is *not* authorization, and
 * treating it as one would let a failed request produce a numerical analysis; the qualitative
 * mode is the honest answer there, and its reason is the failure's own sentence.
 */
import type { DiscoverRow } from "../discover/discover-rows.js";
import type { AutopsyRequest } from "./autopsy-link.js";

export type { AutopsyRequest } from "./autopsy-link.js";

export type StrategyAssumptions = {
  readonly poolAddress: string;
  readonly poolName: string;
  readonly mechanism: string | null;
  readonly tokens: readonly string[];
  readonly positionSize: string;
  readonly rangeWidth: string;
  readonly feeAssumption: string;
  readonly lookbackDays: number;
};

export type SensitivityScenario = {
  readonly name: string;
  readonly description: string;
  readonly widthPct: number;
  readonly explanation: string;
};

/**
 * One assumption a live market record can state, with whether it is actually known.
 *
 * A flat `string` containing `"Unknown"` would lose the difference between "the provider did
 * not report this" and "nothing could have produced this yet", which are different findings
 * that want different sentences. So the value is nullable and the reason is always present:
 * a reader is told *why* a cell is empty, and a caller cannot print a gap as a fact.
 */
export type LiveAssumption = {
  readonly label: string;
  readonly value: string | null;
  /** Why the value is unknown. Empty when it is known. */
  readonly reason: string;
};

/**
 * The three modes, as a closed union.
 *
 * A single shape with nullable fields would let a caller read a numerical figure from a
 * qualitative analysis; a union makes that a type error.
 *
 * ## Why `live-only` is its own mode and not a qualitative case
 *
 * A pool read live has a market record — a name, a pair, a venue, real figures — and no
 * committed snapshot. So this module *can* state its assumptions (they come from the
 * record) and it still cannot produce a numerical autopsy, because the engine needs
 * verified evidence that does not exist. That is a third combination, and folding it into
 * `qualitative` would either throw away assumptions the page has or let a reader believe a
 * result could exist for this pool if only they had the right link.
 *
 * It cannot be `result-backed` either: `authorized: false` is what stops that, and the
 * type says so.
 *
 * ## Why its assumptions are not `StrategyAssumptions`
 *
 * `StrategyAssumptions` has seven non-nullable-ish fields because a Planner result named
 * all seven. A live-only pool knows three and cannot know the other four — not because the
 * API omitted them, but because they are outputs of a run that does not exist. Reusing the
 * committed shape would mean writing `"Unknown"` into `positionSize` and `0` into
 * `lookbackDays`: two values that are not measurements and that a later caller could read
 * as one. `LiveAssumption` carries the reason instead, so there is nothing to misread.
 */
export type StrategyAutopsyData =
  | {
      readonly mode: "qualitative";
      readonly authorized: boolean;
      readonly reason: string | null;
      readonly assumptions: StrategyAssumptions | null;
      readonly sensitivities: readonly SensitivityScenario[];
    }
  | {
      readonly mode: "live-only";
      readonly authorized: false;
      readonly reason: string;
      readonly assumptions: readonly LiveAssumption[];
      readonly sensitivities: readonly SensitivityScenario[];
    }
  | {
      readonly mode: "result-backed";
      readonly authorized: true;
      readonly reason: null;
      readonly assumptions: StrategyAssumptions;
      readonly sensitivities: readonly SensitivityScenario[];
      readonly request: AutopsyRequest;
    };

/**
 * The assumptions a request states, read from the link rather than invented.
 *
 * Returns `null` when there is no request or no matching row: the assumptions are then
 * not known, which is different from "the assumptions are the defaults".
 */
export function extractAssumptions(
  row: DiscoverRow | null,
  request: AutopsyRequest | null,
): StrategyAssumptions | null {
  if (row === null || request === null) return null;

  return {
    poolAddress: row.entry.pool,
    poolName: row.entry.name,
    mechanism: row.snapshot?.pool.type ?? null,
    tokens: row.symbols,
    positionSize: `$${request.sizeUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}`,
    rangeWidth: `±${request.widthPct}%`,
    feeAssumption: `${(request.feeTier * 100).toFixed(4)}%`,
    lookbackDays: request.lookbackDays,
  };
}

/**
 * Range sensitivity scenarios for research exploration.
 *
 * Descriptive only: they explain the trade-off and do not compute an unauthorized
 * simulation output.
 */
export function generateSensitivityScenarios(): readonly SensitivityScenario[] {
  return [
    {
      name: "Narrow range (±5%)",
      description: "Tight around entry; more fee exposure but higher risk of exit",
      widthPct: 5,
      explanation:
        "A narrow range captures more fee volume while price stays inside it, and exits sooner once it does not. The trade-off is more rebalancing and more divergence cost.",
    },
    {
      name: "Medium range (±10%)",
      description: "Balanced exposure; typical for moderate volatility",
      widthPct: 10,
      explanation:
        "A medium range balances fee capture against the risk of going out of range. Whether it holds depends on the window, which the stability screen measures.",
    },
    {
      name: "Wide range (±20%)",
      description: "Wide protection; lower fee capture but longer holding period",
      widthPct: 20,
      explanation:
        "A wider range reduces exit events and captures less fee volume per trade. The trade-off is less fee income against less rebalancing.",
    },
  ];
}

/**
 * Analyze a strategy, in whichever mode the inputs support.
 *
 * `request` is the Planner result link, when there is one. Authorization is always read
 * from the canonical capability state: an unresolved or unauthorized pool cannot gain
 * numerical analysis through this module.
 */
export function analyzeStrategy(
  row: DiscoverRow | null,
  request: AutopsyRequest | null,
): StrategyAutopsyData {
  if (row === null) {
    return {
      mode: "qualitative",
      authorized: false,
      reason: "No pool selected.",
      assumptions: null,
      sensitivities: [],
    };
  }

  const authorized = row.capability.state === "simulation-available";
  const reason = authorized ? null : row.capability.reason;
  const sensitivities = generateSensitivityScenarios();

  if (authorized && request !== null && request.pool === row.entry.pool) {
    const assumptions = extractAssumptions(row, request);
    if (assumptions !== null) {
      return {
        mode: "result-backed",
        authorized: true,
        reason: null,
        assumptions,
        sensitivities,
        request,
      };
    }
  }

  return {
    mode: "qualitative",
    authorized,
    reason,
    assumptions: null,
    sensitivities,
  };
}
