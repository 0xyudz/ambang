/**
 * The research modules, and their actual current state.
 *
 * All four modules are now implemented as standalone research workspaces.
 * Each one is accessible via its own route and provides independent analysis.
 */
export type ResearchState = "live" | "research-only";

/** What module link should point to. */
export type ResearchTarget =
  /** A fixed route to the actual implemented module. */
  | { readonly kind: "route"; readonly href: string };

export type ResearchModule = {
  readonly id: string;
  readonly name: string;
  readonly question: string;
  readonly state: ResearchState;
  /** What a reader can actually see today, in one sentence. */
  readonly today: string;
  /** Where the working part is, or `null` for a module with nothing to open. */
  readonly target: ResearchTarget | null;
  /** What the link opens, in the reader's terms. `null` when there is no link. */
  readonly linkLabel: string | null;
};

export const RESEARCH_MODULES: readonly ResearchModule[] = [
  {
    id: "pool-risk-passport",
    name: "Pool Risk Passport",
    question:
      "What has to be true about this pool for a position on it to be safe at all — who else holds the supply, who can withdraw it, and what the token is a claim on?",
    state: "live",
    today:
      "Fully implemented. Inspect any pool's identity, evidence, mechanism classification, coverage, risk observations, and known limitations. Routes to committed pool snapshots and audit trails.",
    target: { kind: "route", href: "#/research" },
    linkLabel: "Open Pool Risk Passport",
  },
  {
    id: "historical-market-analysis",
    name: "Historical Market Analysis",
    question:
      "What regime was this pool in during the window, and would a range chosen in one regime have survived the next?",
    state: "live",
    today:
      "Fully implemented. Inspect observed OHLCV, volume, trade activity, freshness, completeness, and historical coverage. Real market data from CoinGecko bridge with explicit provenance.",
    target: { kind: "route", href: "#/research" },
    linkLabel: "Open Historical Market Analysis",
  },
  {
    id: "cross-venue-intelligence",
    name: "Cross-Venue Intelligence",
    question:
      "If this position were opened on the same pair at a different venue, what would the fee, the depth and the costs do to the answer?",
    state: "live",
    today:
      "Fully implemented. Compare pools matching a token pair across different venues. Every metric labeled with explicit comparability status (comparable/partial/unavailable). No fabricated comparisons.",
    target: { kind: "route", href: "#/research" },
    linkLabel: "Open Cross-Venue Intelligence",
  },
  {
    id: "strategy-autopsy",
    name: "Strategy Autopsy",
    question:
      "For a position that lost money, which term of the arithmetic did the damage — fees, divergence, the cost model, or the width?",
    state: "research-only",
    today:
      "Fully implemented. Inspect strategy assumptions and range sensitivity trade-offs. Qualitative analysis available for research-only pools. Full simulation available in Planner for authorized pools.",
    target: { kind: "route", href: "#/research" },
    linkLabel: "Open Strategy Autopsy",
  },
];

export const STATE_LABEL: Readonly<Record<ResearchState, string>> = {
  live: "Fully implemented",
  "research-only": "Research available",
};
