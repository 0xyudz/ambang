/**
 * Exit dependency: how much of a token's stable exit runs through *this* pool.
 *
 * ## The question, and why the subject is still the position
 *
 * Every other screen in Ambang asks about a range you drew. This one asks a
 * property of the venue that range lives in: if the token's only real exit is the
 * pool you are providing liquidity to, then your range is exposed to a risk the
 * price series cannot show, because the price series is computed from that same
 * pool's trades.
 *
 * The subject is therefore the **position's venue**, not the token. Nothing here
 * scores a token or recommends one; a pool that holds 87% of a token's stable exit
 * is not a "bad token", it is a venue where leaving is a single point of failure.
 *
 * ## Why this is measured and not modelled
 *
 * The figure is a ratio of `reserve_in_usd` values the API reports, summed over the
 * pools that pair the token against a stablecoin. It is arithmetic on published
 * numbers, so a reader can re-add them from the same endpoint. It is emphatically
 * *not* a price-impact estimate: reserve is not depth, and this product does not
 * pretend a stress scenario can be computed from TVL. That is why there is no
 * "what if 30% of liquidity leaves" figure anywhere in this type.
 *
 * ## Why the share is a bound
 *
 * The token→pools endpoint pages 20 rows at a time with no documented last page.
 * On the recorded tokens, page 1 held 91-97% of observed reserve, so the pools a
 * bounded fetch misses are all small. That makes `sharePct` an **upper bound** on
 * the true share and `observedReserveUsd` a **lower bound** on the true total. Both
 * facts travel with the data, so no screen can print the share as if it were exact.
 */

/**
 * How a route's counterparty was classified.
 *
 * `stable` is the only class that counts toward the exit figure. `volatile` and
 * `same-token` routes are kept so the panel can say how much was excluded and why,
 * because "we only counted stable exits" is a claim the reader should be able to
 * check.
 */
export type RouteClass = "stable" | "volatile" | "same-token";

/** One pool that pairs the token against something. */
export type ExitRoute = {
  readonly poolAddress: string;
  readonly dex: string | null;
  readonly poolName: string;
  /** `reserve_in_usd`, parsed. Non-finite values are excluded before this point. */
  readonly reserveUsd: number;
  /** The mint on the other side of the pair. */
  readonly counterpartyMint: string;
  readonly counterpartySymbol: string | null;
  readonly routeClass: RouteClass;
};

/**
 * Why an exit share could not be stated.
 *
 * Each is a different sentence, and none of them is a zero. A token with no stable
 * pool at all is a different situation from a token whose routes could not be
 * fetched, and a product that rendered both as "0%" would be inventing a finding.
 *
 * `this-pool-not-stable` and `this-pool-not-scanned` are deliberately separate. The
 * first is a **measured** fact: the scan saw this pool and its counterparty is not a
 * configured stablecoin, so the pool is genuinely off the token's stable path. The
 * second is an **absence of evidence**: the bounded scan never reached this pool, so
 * nothing was learned about it. Collapsing them would let a page-limit artefact read
 * as a finding about the venue.
 */
export type ExitUnavailable =
  | "no-stable-route"
  | "this-pool-not-stable"
  | "this-pool-not-scanned"
  | "no-routes";

export type ExitDependency = {
  /** The token the position's volatile side is denominated in. */
  readonly tokenMint: string;
  readonly tokenSymbol: string | null;
  /**
   * Sum of `reserveUsd` over routes classified `stable`. A **lower bound**: pools
   * beyond the fetch depth are not included, and they are all smaller than the
   * smallest observed one.
   */
  readonly observedReserveUsd: number;
  /** The position's own pool reserve, or `null` when it is not a stable route. */
  readonly thisPoolReserveUsd: number | null;
  /**
   * `thisPoolReserveUsd / observedReserveUsd`, as a percentage. **An upper bound**,
   * for the reason in the type's header. `null` when it cannot be stated.
   */
  readonly sharePct: number | null;
  /**
   * Herfindahl index over the stable routes' reserve shares, 0..1.
   *
   * Kept alongside the share because they answer different questions: the share
   * says how much runs through *your* pool, the index says whether the exit is
   * spread over many venues or concentrated in a few. A pool holding 30% of a
   * 5-venue market and a pool holding 30% of a 2-venue market are not the same
   * position.
   */
  readonly concentrationHhi: number | null;
  /** `1 / concentrationHhi`: how many equally-sized venues the exit behaves like. */
  readonly effectiveVenues: number | null;
  /** Stable routes observed, sorted by reserve descending. */
  readonly stableRoutes: readonly ExitRoute[];
  /** Routes excluded from the share, with their class, so the exclusion is visible. */
  readonly excludedRoutes: readonly ExitRoute[];
  /** Pools observed in total, including excluded ones. */
  readonly routesObserved: number;
  /**
   * `true` when the fetch stopped at its page limit rather than at a short page,
   * which is what makes the share an upper bound. `false` means every page came
   * back full and the list may continue.
   */
  readonly truncated: boolean;
  /** `null` when a share was stated. */
  readonly unavailable: ExitUnavailable | null;
};

/**
 * One pool's entry in the exit-scan catalogue.
 *
 * Records which token a recorded pool depends on, so a reader holding a pool address
 * can find the scan without parsing the pool's display name. `tokenSymbol` is copied
 * here for the same reason the scan carries it: so a label never has to be invented
 * at render time.
 */
export type ExitScanIndexEntry = {
  readonly pool: string;
  readonly tokenMint: string;
  readonly tokenSymbol: string | null;
  /** `true` when the scan hit its page limit, so its share is an upper bound. */
  readonly truncated: boolean;
  readonly fetchedAt: string;
};

/**
 * A recorded scan, as committed to `data/exit/{mint}.json`.
 *
 * ## Why the raw routes are stored, not just the share
 *
 * The share is arithmetic on `reserve_in_usd`, so storing only the answer would make
 * it unverifiable: a reader could not re-add the numbers, and a bug in the sum would
 * be invisible in the file. Storing the routes means the committed evidence and the
 * published figure are the same data, which is the argument the snapshots make too.
 *
 * ## Why `stableMints` is copied into the file
 *
 * The classification depends on which mints counted as stable at record time. If that
 * list changes, an old scan would silently be re-interpreted under the new list and
 * its share would move without anything on disk changing. Copying the list makes the
 * scan self-describing, so a reader can see exactly what rule produced it.
 *
 * ## Why there is no `thisPool` here
 *
 * The scan is a property of the **token's market**, not of a position: every pool that
 * pairs the token against a stablecoin. Two positions in two different SOL pools
 * depend on exactly the same set, so storing the pool under test would duplicate the
 * file per position and let the copies drift. Which pool is being asked about is a
 * parameter of the question, supplied at read time.
 */
export type ExitScan = {
  readonly schemaVersion: 1;
  readonly network: string;
  readonly tokenMint: string;
  readonly tokenSymbol: string | null;
  readonly fetchedAt: string;
  /** The mint→symbol table that was in force when this scan was taken. */
  readonly stableMints: Readonly<Record<string, string>>;
  /** `true` when the scan hit its page limit, making every share an upper bound. */
  readonly truncated: boolean;
  readonly routes: readonly {
    readonly poolAddress: string;
    readonly dex: string | null;
    readonly poolName: string;
    readonly reserveUsd: number;
    readonly baseMint: string;
    readonly quoteMint: string;
    readonly baseSymbol: string | null;
    readonly quoteSymbol: string | null;
  }[];
  /** Rows that could not be mapped, with the reason. Never silently dropped. */
  readonly skipped: readonly string[];
};
