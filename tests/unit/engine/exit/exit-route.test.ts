import { describe, it, expect } from "vitest";

import { classifyRoute, concentrationHhi, exitUnavailable } from "../../../../core/engine/exit/exit-route.js";
import type { RawExitRoute } from "../../../../core/engine/exit/exit-route.js";

/**
 * Route classification is the one place a symbol could be mistaken for an identity.
 *
 * The assertions below pin the rule: a route's class comes from its counterparty
 * **mint**, and a pool pairing the token against itself is neither an exit nor a
 * volatile route but its own class. The `same-token` case is not hypothetical — a
 * wash pool would otherwise land in `volatile` and quietly inflate the excluded count
 * a reader is told to trust.
 */

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const SKHY = "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3";
const MU = "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1";
const THIS_POOL = "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi";

const STABLE_MINTS = { [USDC]: "USDC", [USDT]: "USDT" };

function route(overrides: Partial<RawExitRoute> = {}): RawExitRoute {
  return {
    poolAddress: "PoolA",
    dex: "meteora",
    poolName: "SKHY / USDC",
    reserveUsd: 1000,
    baseMint: SKHY,
    quoteMint: USDC,
    baseSymbol: "SKHY",
    quoteSymbol: "USDC",
    ...overrides,
  };
}

describe("classifyRoute", () => {
  it("classifies a stable counterparty as a stable route whichever side it is on", () => {
    expect(classifyRoute(route(), SKHY, THIS_POOL, STABLE_MINTS).route.routeClass).toBe("stable");
    expect(
      classifyRoute(
        route({ baseMint: USDC, quoteMint: SKHY, baseSymbol: "USDC", quoteSymbol: "SKHY" }),
        SKHY,
        THIS_POOL,
        STABLE_MINTS,
      ).route.routeClass,
    ).toBe("stable");
  });

  it("classifies a non-stable counterparty as volatile", () => {
    const other = route({ quoteMint: MU, quoteSymbol: "MU", poolName: "SKHY / MU" });
    expect(classifyRoute(other, SKHY, THIS_POOL, STABLE_MINTS).route.routeClass).toBe("volatile");
  });

  it("gives a token-paired-with-itself pool its own class, not volatile", () => {
    const wash = route({ quoteMint: SKHY, quoteSymbol: "SKHY", poolName: "SKHY / SKHY" });
    expect(classifyRoute(wash, SKHY, THIS_POOL, STABLE_MINTS).route.routeClass).toBe("same-token");
  });

  it("reads the counterparty from the side that is not the token", () => {
    const classified = classifyRoute(
      route({ baseMint: USDC, quoteMint: SKHY, baseSymbol: "USDC", quoteSymbol: "SKHY" }),
      SKHY,
      THIS_POOL,
      STABLE_MINTS,
    );
    expect(classified.route.counterpartyMint).toBe(USDC);
    expect(classified.route.counterpartySymbol).toBe("USDC");
  });

  it("marks the pool under test, and only that pool", () => {
    expect(classifyRoute(route({ poolAddress: THIS_POOL }), SKHY, THIS_POOL, STABLE_MINTS).isThisPool).toBe(true);
    expect(classifyRoute(route({ poolAddress: "OtherPool" }), SKHY, THIS_POOL, STABLE_MINTS).isThisPool).toBe(false);
  });

  it("does not treat an unconfigured mint as stable even when its symbol says USDC", () => {
    const impostor = route({ quoteMint: MU, quoteSymbol: "USDC", poolName: "SKHY / USDC" });
    expect(classifyRoute(impostor, SKHY, THIS_POOL, STABLE_MINTS).route.routeClass).toBe("volatile");
  });
});

describe("concentrationHhi", () => {
  it("is 1 when one route holds everything", () => {
    expect(concentrationHhi([route({ reserveUsd: 500 })])).toBeCloseTo(1, 12);
  });

  it("is 1/n when n routes are equal", () => {
    const equal = [route({ reserveUsd: 100 }), route({ reserveUsd: 100 }), route({ reserveUsd: 100 }), route({ reserveUsd: 100 })];
    expect(concentrationHhi(equal)).toBeCloseTo(0.25, 12);
  });

  it("is null for an empty set rather than zero", () => {
    expect(concentrationHhi([])).toBeNull();
  });

  it("is null when every reserve is zero, since shares are undefined", () => {
    expect(concentrationHhi([route({ reserveUsd: 0 })])).toBeNull();
  });

  it("rises as one route takes a larger share", () => {
    const spread = concentrationHhi([route({ reserveUsd: 100 }), route({ reserveUsd: 100 })]);
    const lopsided = concentrationHhi([route({ reserveUsd: 190 }), route({ reserveUsd: 10 })]);
    expect(lopsided).toBeGreaterThan(spread!);
  });
});

describe("exitUnavailable", () => {
  it("names the reason rather than returning a zero share", () => {
    expect(exitUnavailable(0, null, 0, false)).toBe("no-routes");
    expect(exitUnavailable(0, null, 5, false)).toBe("no-stable-route");
    expect(exitUnavailable(3, null, 5, true)).toBe("this-pool-not-stable");
  });

  it("separates a pool measured as volatile from one the scan never reached", () => {
    // The same absence of a reserve, two different claims: one is a fact about the
    // venue, the other is a gap in the fetch.
    expect(exitUnavailable(3, null, 5, true)).toBe("this-pool-not-stable");
    expect(exitUnavailable(3, null, 5, false)).toBe("this-pool-not-scanned");
  });

  it("returns null when a share can be stated", () => {
    expect(exitUnavailable(3, 100, 5, true)).toBeNull();
  });

  it("reports no-routes before no-stable-route, because it is the earlier fact", () => {
    expect(exitUnavailable(0, null, 0, false)).toBe("no-routes");
  });

  it("reports no-stable-route before the pool's own status, since it explains it", () => {
    expect(exitUnavailable(0, null, 5, false)).toBe("no-stable-route");
  });
});
