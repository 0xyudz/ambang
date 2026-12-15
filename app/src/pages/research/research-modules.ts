/**
 * The research modules, and their actual current state.
 *
 * ## Why a target can be a route *template* rather than a fixed href
 *
 * Three of the four modules are standalone screens with their own route, but the
 * Passport and the Historical Analysis screens are addressed by a **pool**, not by a
 * module name: `#/research-passport/{pool}`. A static table cannot know which pool a
 * reader will want, and inventing one here would be exactly the "default pool" the
 * product refuses to guess. So the table records the route *base* and
 * `research-links.ts` fills in the address from the committed catalogue.
 *
 * ## Why the wording avoids "Fully implemented"
 *
 * A React page existing is not the same claim as a module being able to answer its
 * question. `availability` therefore states what the module can do with the data that
 * is actually committed: the Passport is complete for committed pools and explicitly
 * limited for live-only ones; the Historical screen can only show the window the bridge
 * returned; Cross-Venue can compare only metrics whose identity and units line up; and
 * Strategy Autopsy is qualitative unless a real Planner result is handed to it.
 */
export type ResearchState = "live" | "research-only";

/** What module link should point to. */
export type ResearchTarget =
  /** A fixed route with no pool: the screen asks for a pair or a pool itself. */
  | { readonly kind: "route"; readonly href: string }
  /** A route addressed by a pool, resolved against the committed catalogue. */
  | { readonly kind: "pool-route"; readonly base: string };

export type ResearchModule = {
  readonly id: string;
  readonly name: string;
  readonly question: string;
  readonly state: ResearchState;
  /** What availability means for this module, in the reader's terms. */
  readonly availability: string;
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
    availability: "Available for committed pools; limited for live-only pools",
    today:
      "Open any committed pool's identity, recorded evidence, mechanism classification, scan coverage, risk observations, and known limitations. A pool that exists only in live market data is shown as a limited passport, never as a complete one.",
    target: { kind: "pool-route", base: "#/research-passport" },
    linkLabel: "Open Pool Risk Passport",
  },
  {
    id: "historical-market-analysis",
    name: "Historical Market Analysis",
    question:
      "What regime was this pool in during the window, and would a range chosen in one regime have survived the next?",
    state: "live",
    availability: "Available for committed pools, limited to the window the bridge returned",
    today:
      "Read observed hourly OHLCV, volume, and recent trades for a committed pool. Derived figures are labelled as derived, and anything the source did not return is shown as a gap rather than as zero.",
    target: { kind: "pool-route", base: "#/research-historical" },
    linkLabel: "Open Historical Market Analysis",
  },
  {
    id: "cross-venue-intelligence",
    name: "Cross-Venue Intelligence",
    question:
      "If this position were opened on the same pair at a different venue, what would the fee, the depth and the costs do to the answer?",
    state: "live",
    availability: "Available, metric by metric — most metrics are partial or unavailable",
    today:
      "Compare pools that match a token pair, from the committed catalogue and from a live pool you arrived with. Each metric carries its own comparability verdict — comparable, partial, not comparable, insufficient data, or unverified identity — with the reason, and no number is shown when the metric cannot be compared.",
    target: { kind: "route", href: "#/research-cross-venue" },
    linkLabel: "Open Cross-Venue Intelligence",
  },
  {
    id: "strategy-autopsy",
    name: "Strategy Autopsy",
    question:
      "For a position that lost money, which term of the arithmetic did the damage — fees, divergence, the cost model, or the width?",
    state: "research-only",
    availability: "Qualitative for a live pool; numerical only with a real Planner result",
    today:
      "Explain what an LP strategy assumes and how range width trades off fee capture against exit risk. A numerical autopsy is shown only when the module is opened from an actual Planner result; opened on a live pool it states the assumptions the market record carries and names the four it cannot know.",
    target: { kind: "route", href: "#/research-strategy-autopsy" },
    linkLabel: "Open Strategy Autopsy",
  },
];

export const STATE_LABEL: Readonly<Record<ResearchState, string>> = {
  live: "Available",
  "research-only": "Research only",
};
