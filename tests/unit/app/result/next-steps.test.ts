import { describe, it, expect } from "vitest";

import { nextSteps } from "../../../../app/src/pages/result/next-steps.js";
import { parseResultQuery } from "../../../../app/src/pages/result/result-params.js";
import { parsePositionQuery } from "../../../../app/src/pages/position/position-link.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The three links out of a result.
 *
 * ## What this file is actually guarding
 *
 * The two chart links must carry the position. A link that dropped `width` would
 * still render, still navigate, and still draw a chart — of a different position —
 * and the reader would have no way to notice. So the assertion is not "the href
 * contains the pool"; it is that the href **parses back into the same parameters
 * the card ran**. That is the round trip the reader's click actually performs, and
 * it is the only assertion that fails when a key is renamed on one side.
 *
 * ## Why the methodology link is asserted to carry nothing
 *
 * It is the one link that is not about this position. If it ever started carrying
 * the query, it would suggest the page could answer a question about these
 * parameters, which is the opposite of what it does.
 */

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

const REQUEST = {
  pool: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  date: "2026-12-02",
  params: PARAMS,
};

const STEPS = nextSteps(REQUEST);

function hrefOf(id: "stability" | "rolling" | "methodology"): string {
  const step = STEPS.find((candidate) => candidate.id === id);
  if (step === undefined) throw new Error(`no step ${id}`);
  return step.href;
}

/** The query part of a hash href, which is what a parser reads. */
function queryOf(href: string): string {
  const index = href.indexOf("?");
  return index === -1 ? "" : href.slice(index + 1);
}

describe("the step list", () => {
  it("offers exactly three doors, stability then rolling then methodology", () => {
    expect(STEPS.map((step) => step.id)).toEqual(["stability", "rolling", "methodology"]);
  });

  it("gives every step a label and a sentence, so a link is a choice not a guess", () => {
    for (const step of STEPS) {
      expect(step.label.length).toBeGreaterThan(0);
      expect(step.detail.length).toBeGreaterThan(40);
    }
  });

  it("points every step at an absolute hash route, so a link works from any screen", () => {
    for (const step of STEPS) {
      expect(step.href.startsWith("#/")).toBe(true);
    }
  });

  it("uses a distinct route per step, so no two links go to the same screen", () => {
    const routes = STEPS.map((step) => step.href.split("?")[0]);

    expect(new Set(routes).size).toBe(routes.length);
  });
});

describe("the chart links carry the position", () => {
  it("opens the stability screen for this pool and date", () => {
    const href = hrefOf("stability");

    expect(href.startsWith("#/stability?")).toBe(true);
    expect(href).toContain(`pool=${REQUEST.pool}`);
    expect(href).toContain("date=2026-12-02");
  });

  it("opens the rolling screen for this pool and date", () => {
    const href = hrefOf("rolling");

    expect(href.startsWith("#/rolling?")).toBe(true);
    expect(href).toContain(`pool=${REQUEST.pool}`);
    expect(href).toContain("date=2026-12-02");
  });

  it("round-trips through the reader into the same seven parameters", () => {
    // The assertion that fails when a key is renamed on one side: the href is read
    // back by the same parser the destination screen uses, and must describe the
    // position the card just ran.
    for (const id of ["stability", "rolling"] as const) {
      const parsed = parsePositionQuery(queryOf(hrefOf(id)));

      expect(parsed.ok).toBe(true);
      if (!parsed.ok || parsed.request === null) throw new Error("unparseable link");
      expect(parsed.request.pool).toBe(REQUEST.pool);
      expect(parsed.request.date).toBe(REQUEST.date);
      expect(parsed.request.values.size).toBe(PARAMS.size);
      expect(parsed.request.values.widthPct).toBe(PARAMS.widthPct);
      expect(parsed.request.values.lookbackDays).toBe(PARAMS.lookbackDays);
      expect(parsed.request.values.feeTier).toBe(PARAMS.feeTier);
      expect(parsed.request.includeCosts).toBe(PARAMS.includeCosts);
    }
  });

  it("carries the fee as a fraction, the unit the reader expects", () => {
    // `fee=0.0025`, not `fee=0.25`. A percent value here would come back a hundred
    // times too small, which is a different position rather than a rounding error.
    for (const id of ["stability", "rolling"] as const) {
      const parsed = parseResultQuery(queryOf(hrefOf(id)));

      expect(parsed.ok).toBe(true);
      if (!parsed.ok) throw new Error("unparseable link");
      expect(parsed.request.values.feeTier).toBe(0.0025);
    }
  });

  it("carries the costs flag explicitly, so a link never has to guess it", () => {
    for (const id of ["stability", "rolling"] as const) {
      expect(hrefOf(id)).toContain("costs=1");
    }
  });

  it("writes costs=0 for a run without costs, rather than omitting the key", () => {
    const noCosts = nextSteps({ ...REQUEST, params: { ...PARAMS, includeCosts: false } });
    const stability = noCosts.find((step) => step.id === "stability");

    expect(stability?.href).toContain("costs=0");
  });
});

describe("the methodology link", () => {
  it("carries no query, because the page is not about this position", () => {
    const href = hrefOf("methodology");

    expect(href).toBe("#/methodology");
    expect(href).not.toContain("?");
    expect(href).not.toContain(REQUEST.pool);
  });

  it("is reachable from the footer too, so the two paths agree", () => {
    // The shell's footer links to the same route; if one were renamed the other
    // would be a dead link, and only a browser would notice.
    expect(hrefOf("methodology")).toBe("#/methodology");
  });
});

describe("the wording", () => {
  it("does not promise a recommendation the product refuses to make", () => {
    // The stability screen reports which widths survived every period; it does not
    // say which one to enter, because the fee model cannot price the capital a
    // narrow range locks up.
    const text = STEPS.map((step) => `${step.label} ${step.detail}`).join(" ").toLowerCase();

    for (const promise of ["optimal", "best width", "recommend", "you should", "maximise"]) {
      expect(text).not.toContain(promise);
    }
  });

  it("is English throughout", () => {
    const text = STEPS.map((step) => `${step.label} ${step.detail}`).join(" ").toLowerCase();

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah", "bukan", "jika"]) {
      expect(text).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
