import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { RESEARCH_MODULES, STATE_LABEL } from "../../../app/src/pages/research/research-modules.js";
import { resolveModules } from "../../../app/src/pages/research/research-links.js";
import { ResearchPage } from "../../../app/src/pages/research/ResearchPage.js";
import { intelligenceSteps } from "../../../app/src/pages/intelligence/intelligence-steps.js";
import { plannerSteps } from "../../../app/src/pages/planner/planner-steps.js";
import { parsePositionQuery } from "../../../app/src/pages/position/position-link.js";
import type { AnalysisPosition } from "../../../app/src/pages/intelligence/intelligence-steps.js";
import type { SimParams } from "../../../core/types/sim-params.js";
import type { DiscoverRow } from "../../../app/src/pages/discover/discover-rows.js";
import type { SnapshotIndexEntry } from "../../../core/types/snapshot.js";

/**
 * The two area tables, and the honesty rules that constrain them.
 *
 * ## Why the research table is tested rather than trusted
 *
 * The brief names four research modules and none of them is finished. The failure mode
 * is not a crash — it is a page that describes a module in the present tense and leaves
 * the reader to discover the emptiness by clicking. So the assertions here are about
 * what the page *may not* say: no planned module carries a link, every module states
 * what exists today, and no module claims to be complete.
 *
 * ## Why the step tables are tested
 *
 * `runsEngine` is the field the landing page uses to decide whether to withhold a door.
 * A step whose screen runs the engine and which declared `runsEngine: false` would be a
 * door to a refusal — the exact bug the component exists to prevent — so the flag is
 * asserted against the screen it names, not against itself.
 *
 * ## Why the Intelligence links are read back rather than compared to a string
 *
 * They used to be compared to a literal `#/stability?pool=abc123`, which pinned the exact
 * defect this file now guards against: that link names a pool with no date and no
 * parameters, and `parsePositionQuery` refuses it. A string comparison cannot see that,
 * because both the writer and the assertion agreed on the wrong shape. Reading the href
 * back through the destination's own parser is the only assertion that fails when the door
 * and the screen disagree.
 */

const ENTRY: SnapshotIndexEntry = {
  pool: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  name: "SOL / USDC",
  dex: "raydium-clmm",
  date: "2026-12-02",
  canonicalHash: "sha256:cf75",
  candles: 216,
  firstTs: 1_777_507_200,
  lastTs: 1_796_083_200,
};

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

const POSITION: AnalysisPosition = { pool: ENTRY.pool, date: ENTRY.date, params: PARAMS };

/** The query part of a hash href, which is what a parser reads. */
function queryOf(href: string): string {
  const index = href.indexOf("?");
  return index === -1 ? "" : href.slice(index + 1);
}

/**
 * One catalogue row, carrying only what link resolution reads.
 *
 * `capability` and `snapshot` are unreachable from `resolveModules`, which looks at the
 * coverage flags and the date. Building the two fields as obviously-empty values keeps
 * the fixture honest: if the resolver ever starts reading a snapshot, this fixture cannot
 * silently supply one.
 */
function row(overrides: {
  pool?: string;
  date?: string;
  exit?: boolean;
  basis?: boolean;
}): DiscoverRow {
  return {
    entry: { ...ENTRY, pool: overrides.pool ?? ENTRY.pool, date: overrides.date ?? ENTRY.date },
    snapshot: null,
    symbols: [],
    capability: { state: "research-only", reason: "not classified", rule: "R01" },
    coverage: {
      hourly: false,
      basis: overrides.basis ?? false,
      exit: overrides.exit ?? false,
    },
  };
}

/** A catalogue with one exit scan and one basis scan, on different pools. */
const ROWS: readonly DiscoverRow[] = [
  row({ pool: "exitPool", date: "2026-12-04", exit: true }),
  row({ pool: "basisPool", date: "2026-12-03", basis: true }),
  row({ pool: "plainPool", date: "2026-12-05" }),
];

describe("the research modules", () => {
  it("lists exactly the four the brief names", () => {
    expect(RESEARCH_MODULES.map((module) => module.id)).toEqual([
      "pool-risk-passport",
      "cross-venue-intelligence",
      "strategy-autopsy",
      "historical-market-analysis",
    ]);
  });

  it("gives every module a question, so the page says why anyone would want it", () => {
    for (const module of RESEARCH_MODULES) {
      expect(module.question.trim().length).toBeGreaterThan(20);
    }
  });

  it("gives every module a 'today' sentence that is not empty", () => {
    for (const module of RESEARCH_MODULES) {
      expect(module.today.trim().length).toBeGreaterThan(20);
    }
  });

  it("never claims a module is finished", () => {
    // The union is `planned | partial`, deliberately without a `done` member. If one is
    // ever added, this test fails and the page has to be re-argued.
    for (const module of RESEARCH_MODULES) {
      expect(["planned", "partial"]).toContain(module.state);
    }
  });

  it("gives a planned module no target at all", () => {
    // A link on an unbuilt module is the one thing this page may not do: a judge clicks
    // through and finds an empty room.
    const planned = RESEARCH_MODULES.filter((module) => module.state === "planned");

    expect(planned.length).toBeGreaterThan(0);
    for (const module of planned) {
      expect(module.target).toBeNull();
      expect(module.linkLabel).toBeNull();
    }
  });

  it("gives a partial module a target, and a label saying what it opens", () => {
    // "Partly available" with nothing to click tells the reader something true and gives
    // them nothing to do.
    const partial = RESEARCH_MODULES.filter((module) => module.state === "partial");

    expect(partial.length).toBeGreaterThan(0);
    for (const module of partial) {
      expect(module.target).not.toBeNull();
      expect(module.linkLabel?.trim()).toBeTruthy();
    }
  });

  it("points every partial link at a route that exists, or at a pool page", () => {
    const routes = ["#/discover", "#/planner", "#/intelligence", "#/research", "#/methodology", "#/judge-lab"];

    for (const module of resolveModules(ROWS)) {
      if (module.href === null) continue;
      const isRoute = routes.includes(module.href);
      const isPoolPage = module.href.startsWith("#/pool/");
      expect(isRoute || isPoolPage).toBe(true);
    }
  });

  it("labels the two states in words a reader can act on", () => {
    expect(STATE_LABEL.planned).toBe("Not implemented");
    expect(STATE_LABEL.partial).toBe("Partly available");
  });

  it("says which panel actually exists, rather than naming the module again", () => {
    // The detail must be smaller than the module's name, not a restatement of it.
    for (const module of RESEARCH_MODULES.filter((candidate) => candidate.state === "partial")) {
      expect(module.today).not.toBe(module.name);
      expect(module.today.toLowerCase()).toMatch(/panel|audit|scan|comparison/);
    }
  });
});

describe("resolving a module's link against the catalogue", () => {
  it("sends the risk-passport link to a pool page whose exit scan was recorded", () => {
    // The link used to be bare `#/discover`, which landed the reader on a list and left
    // them to guess which pool had the panel. It now names one.
    const passport = resolveModules(ROWS).find((module) => module.id === "pool-risk-passport");

    expect(passport?.href).toBe("#/pool/exitPool");
  });

  it("picks the newest pool that has the recording, not the first in index order", () => {
    // `plainPool` is newer but has no scan; `exitPool` is newer than `basisPool`. A first-
    // match rule would pick whichever the index happened to list first.
    const rows = [
      row({ pool: "older", date: "2026-12-01", exit: true }),
      row({ pool: "newer", date: "2026-12-04", exit: true }),
    ];

    const passport = resolveModules(rows).find((module) => module.id === "pool-risk-passport");
    expect(passport?.href).toBe("#/pool/newer");
  });

  it("gives no link rather than a vague fallback when no pool has the recording", () => {
    // Falling back to Discover is the behaviour this change removes. A module whose panel
    // is on no pool's page must render without a link.
    const passport = resolveModules([row({})]).find((module) => module.id === "pool-risk-passport");

    expect(passport?.href).toBeNull();
    // The label survives, because it describes the target and not the href.
    expect(passport?.linkLabel).toBeTruthy();
  });

  it("sends the two result-card modules to the Planner, where that surface is explained", () => {
    // No committed pool can produce a result card, so pointing at a pool page would
    // promise a panel that is not there. The Planner landing page is where a reader finds
    // out why, which is the relevant information.
    for (const id of ["cross-venue-intelligence", "strategy-autopsy"]) {
      const module = resolveModules(ROWS).find((candidate) => candidate.id === id);
      expect(module?.href).toBe("#/planner");
    }
  });

  it("leaves the planned module without a link in every catalogue", () => {
    const planned = resolveModules(ROWS).find((module) => module.state === "planned");

    expect(planned?.href).toBeNull();
  });
});

describe("the Research page", () => {
  it("renders every module with its state label", () => {
    const html = renderToStaticMarkup(<ResearchPage />);

    for (const module of RESEARCH_MODULES) {
      expect(html).toContain(module.name);
      expect(html).toContain(STATE_LABEL[module.state]);
    }
  });

  it("renders no link for the planned module", () => {
    const html = renderToStaticMarkup(<ResearchPage />);
    const planned = RESEARCH_MODULES.find((module) => module.state === "planned");

    expect(planned).toBeDefined();
    // The planned module's name is followed by no anchor before the next card.
    const after = html.slice(html.indexOf(planned?.name ?? ""));
    const card = after.slice(0, after.indexOf("</article>"));
    expect(card).not.toContain("<a ");
  });

  it("says in its own words that nothing here is a finished product", () => {
    expect(renderToStaticMarkup(<ResearchPage />)).toContain("None of them is a finished product");
  });
});

describe("the Planner steps", () => {
  it("is the two-step path from a pool to a receipt", () => {
    expect(plannerSteps(null).map((step) => step.id)).toEqual(["size", "result"]);
  });

  it("marks only the result step as running the engine", () => {
    // The configurator builds parameters and previews bounds; it simulates nothing. If
    // this flag were wrong, the landing page would withhold the one door that works.
    const steps = plannerSteps(null);

    expect(steps.find((step) => step.id === "size")?.runsEngine).toBe(false);
    expect(steps.find((step) => step.id === "result")?.runsEngine).toBe(true);
  });

  it("carries the pool into the sizing link when one is named", () => {
    expect(plannerSteps("abc123").find((step) => step.id === "size")?.href).toBe("#/size?pool=abc123");
  });

  it("links sizing without a query when no pool is named", () => {
    expect(plannerSteps(null).find((step) => step.id === "size")?.href).toBe("#/size");
  });

  it("does not carry the pool into the result link, which takes no pool parameter", () => {
    // `#/result` reads its whole state from seven query keys; adding `pool=` would be a
    // parameter the parser does not read and a link that looks more specific than it is.
    expect(plannerSteps("abc123").find((step) => step.id === "result")?.href).toBe("#/result");
  });

  it("encodes a pool address rather than splicing it in raw", () => {
    expect(plannerSteps("a/b").find((step) => step.id === "size")?.href).toBe("#/size?pool=a%2Fb");
  });

  it("keeps stability and rolling out of Planner", () => {
    // They answer "how much of this result was the window", which is a question asked
    // after reading one. They belong to Intelligence.
    const ids = plannerSteps(null).map((step) => step.id);

    expect(ids).not.toContain("stability");
    expect(ids).not.toContain("rolling");
  });
});

describe("the Intelligence steps", () => {
  it("is the two ways of measuring how much of a result was luck", () => {
    expect(intelligenceSteps(null).map((step) => step.id)).toEqual(["stability", "rolling"]);
  });

  it("marks both as running the engine, because both re-run the position", () => {
    for (const step of intelligenceSteps(null)) {
      expect(step.runsEngine).toBe(true);
    }
  });

  it("carries the whole position, because a pool-only link is refused by its destination", () => {
    // This used to emit `#/stability?pool=abc123`, and `parsePositionQuery` refuses that
    // link: it names a pool with no date and no parameters. The door was refused by its own
    // destination, so a reader who clicked the only way in met an error describing a mistake
    // they had not made. The assertion is the round trip, because that is what the click does.
    const steps = intelligenceSteps(POSITION);

    for (const step of steps) {
      const parsed = parsePositionQuery(queryOf(step.href));

      expect(parsed.ok).toBe(true);
      if (!parsed.ok || parsed.request === null) throw new Error(`unparseable ${step.id} link`);
      expect(parsed.request.pool).toBe(POSITION.pool);
      expect(parsed.request.date).toBe(POSITION.date);
      expect(parsed.request.values.widthPct).toBe(POSITION.params.widthPct);
      expect(parsed.request.values.size).toBe(POSITION.params.size);
    }
  });

  it("links both bare when there is no position to carry", () => {
    // A bare route is a legitimate entry: the analysis screens fall back to the newest
    // snapshot at the product's default position.
    expect(intelligenceSteps(null).map((step) => step.href)).toEqual(["#/stability", "#/rolling"]);
  });

  it("does not promise a best width, which the product deliberately does not compute", () => {
    // The stability screen's own finding is that the width which holds is not the widest
    // one measured. A step promising an optimum would be a claim the engine never makes.
    for (const step of intelligenceSteps(POSITION)) {
      expect(step.label.toLowerCase()).not.toContain("best");
      expect(step.detail.toLowerCase()).not.toContain("optimal");
    }
  });
});

describe("the two areas do not overlap", () => {
  it("splits the four position screens between them without a duplicate", () => {
    const planner = plannerSteps(null).map((step) => step.id);
    const intelligence = intelligenceSteps(null).map((step) => step.id);
    const all = [...planner, ...intelligence];

    expect(new Set(all).size).toBe(all.length);
    expect(all.slice().sort()).toEqual(["result", "rolling", "size", "stability"]);
  });
});
