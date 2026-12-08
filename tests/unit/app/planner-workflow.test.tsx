import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ResultHeader } from "../../../app/src/pages/result/ResultHeader.js";
import { StepList } from "../../../app/src/pages/context/StepList.js";
import { PoolHeader } from "../../../app/src/pages/discover/PoolDetailPage.js";
import { plannerSteps } from "../../../app/src/pages/planner/planner-steps.js";
import { plannerHref, poolHref } from "../../../app/src/pages/discover/card-links.js";
import { areaOf, parseRoute } from "../../../app/src/routes.js";
import type { Capability } from "../../../app/src/state/capability.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

/**
 * The workflow's links, as one chain rather than four separate claims.
 *
 * ## Why this file exists
 *
 * Phase 2's claim is that a reader can select a pool on Discover and arrive at a
 * configured position on that same pool. That is a *composition* of four modules —
 * `card-links`, `planner-steps`, `routes`, and the screens themselves — and each has its
 * own test. What none of those tests can see is a rename on one side of the chain: the
 * card could emit `#/size?pool=…` while the route parser expected `#/planner?pool=…`, and
 * both files would still pass their own tests while the workflow was broken.
 *
 * So the assertions here are equalities *between* modules, not literals.
 *
 * ## Why the withheld door is asserted here too
 *
 * On this repository every committed pool is refused, so the Planner landing page offers
 * exactly one working door. A regression that made the sizing step conditional on an
 * authorization — the obvious way to "fix" the refusal — would leave the reader with no
 * door at all. That is a workflow claim, so it belongs in this file.
 */

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

const SNAPSHOT = {
  schemaVersion: "1.0.0",
  network: "solana",
  pool: {
    address: POOL,
    name: "SOL / USDC",
    dex: "raydium-clmm",
    type: "clmm",
    reserveInUsd: "5586527.3295",
    poolCreatedAt: "2026-05-01T00:00:00Z",
    feeTier: null,
  },
  fetchedAt: "2026-12-02T16:11:45.877Z",
  provenance: [],
  series: { day: [] },
  canonicalHash: "sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc",
} as unknown as Snapshot;

const REFUSED: Capability = {
  state: "research-only",
  reason: "registry-malformed:absent (rule R01).",
  rule: "R01",
};

describe("the Discover → Planner → configure chain", () => {
  it("hands the pool from the card to the configure step through one link", () => {
    // The card's action and the landing page's first step must be the *same* href: a
    // reader who arrives either way must land on the same screen with the same pool.
    expect(plannerHref(POOL)).toBe(plannerSteps(POOL)[0]?.href);
  });

  it("routes that link back to the sizing screen with the pool attached", () => {
    expect(parseRoute(plannerHref(POOL))).toEqual({ name: "size", pool: POOL });
  });

  it("survives a pool address that has to be escaped in the URL", () => {
    // Base58 addresses never contain a slash, but the escaping is the contract between
    // the writer and the parser, and a reader who hand-edits a link should not land on
    // Discover with no explanation.
    expect(parseRoute(plannerHref("a/b c"))).toEqual({ name: "size", pool: "a/b c" });
  });

  it("keeps the landing page, the configure step and the result in one area", () => {
    // Three screens, one nav item. A split here would highlight Discover while the body
    // rendered the configurator.
    for (const hash of ["#/planner", plannerHref(POOL), "#/result?pool=x&date=y"]) {
      expect(areaOf(parseRoute(hash).name)).toBe("planner");
    }
  });

  it("reaches the pool's own page from the configure step's crumb", () => {
    expect(parseRoute(poolHref(POOL))).toEqual({ name: "pool", pool: POOL });
  });
});

describe("the result's way back", () => {
  const html = renderToStaticMarkup(<ResultHeader snapshot={SNAPSHOT} date="2026-12-02" />);

  it("names the pool, the snapshot day and the venue the receipt would record", () => {
    expect(html).toContain("SOL / USDC");
    expect(html).toContain("raydium-clmm");
    expect(html).toContain("snapshot 2026-12-02");
  });

  it("offers a way to change the configuration without going back through Discover", () => {
    // The whole point: a reader who wants a different width should not have to re-select
    // the pool. The href is the configure step's own, with this pool in it.
    expect(html).toContain(`href="${plannerHref(POOL)}"`);
    expect(html).toContain("Adjust the position");
  });

  it("offers the pool page, so the result is not the only view of the pool", () => {
    expect(html).toContain(`href="${poolHref(POOL)}"`);
    expect(html).toContain("Open the pool page");
  });

  it("links its crumb back to the Planner landing page", () => {
    expect(html).toContain('href="#/planner"');
  });
});

describe("the Planner's doors when the pool cannot be simulated", () => {
  const html = renderToStaticMarkup(
    <StepList steps={plannerSteps(POOL)} capability={REFUSED} />,
  );

  it("still offers sizing, because the configurator runs no engine", () => {
    // Withholding this door would leave the Planner with no working screen at all, which
    // is the failure the reader would experience as "the product is broken".
    expect(html).toContain(`href="${plannerHref(POOL)}"`);
    expect(html).toContain("Size a position");
  });

  it("withholds the result step, with the reason the result screen would give", () => {
    const after = html.slice(html.indexOf("Read the result"));

    expect(after).toContain("Not available for this pool");
    expect(after).toContain("rule R01");
    // A door that does not open would be the shape this product spends its code avoiding.
    expect(after).not.toContain('href="#/result"');
  });

  it("renders the withheld step as text rather than as a disabled control", () => {
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain("<button");
  });

  it("claims nothing either way while the pool is still loading", () => {
    const loading = renderToStaticMarkup(<StepList steps={plannerSteps(POOL)} capability={null} />);
    // Not a refusal and not a door: the link is withheld while the capability is unknown,
    // and the sentence says so rather than reading as "this pool is refused".
    expect(loading).toContain("Checking whether this pool may be simulated");
    expect(loading).not.toContain("Not available for this pool");
  });
});

describe("the pool page's way into the Planner", () => {
  const html = renderToStaticMarkup(
    <PoolHeader pool={POOL} name="SOL / USDC" mode="basic" onChange={() => undefined} />,
  );

  it("carries the selected pool from Discover into the configure step", () => {
    // This is the hop the workflow is made of: a reader selects a pool on Discover, lands
    // on its page, and must be able to plan a position on *that* pool. Before this door
    // existed the only entry was the nav's bare `#/size`, which focuses a different pool.
    expect(html).toContain(`href="${plannerHref(POOL)}"`);
    expect(html).toContain("Size a position");
    expect(parseRoute(plannerHref(POOL))).toEqual({ name: "size", pool: POOL });
  });

  it("offers sizing even when the pool cannot be simulated", () => {
    // Sizing runs no engine, so the door is not gated on the capability. The header does
    // not know the capability at all, which is why it can render before the catalogue
    // loads — and why this assertion is about the door rather than about a state.
    expect(html).not.toContain("Analyze in Planner");
    expect(html).not.toContain("Run simulation");
    expect(html).not.toContain('href="#/result');
  });

  it("is the same href the result page offers, so the two cannot disagree", () => {
    const result = renderToStaticMarkup(<ResultHeader snapshot={SNAPSHOT} date="2026-12-02" />);

    expect(result).toContain(`href="${plannerHref(POOL)}"`);
  });
});
