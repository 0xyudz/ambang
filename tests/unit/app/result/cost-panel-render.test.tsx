import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";

import { CostPanelView } from "../../../../app/src/pages/result/CostPanelView.js";
import { ResultCard } from "../../../../app/src/pages/result/ResultCard.js";
import { costPanel, poolTierOf } from "../../../../app/src/pages/result/cost-panel-lines.js";
import { simulate } from "../../../../core/engine/simulate.js";
import { slippageUsed } from "../../../../core/format/assumption-lines.js";
import { POOL_FEE_LABEL } from "../../../../core/format/cost-breakdown.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The panel as it renders, over a **real** recorded snapshot.
 *
 * Two things are pinned here that the unit tests cannot see:
 *
 *   1. The panel adds **zero** `.assumption` paragraphs. `result-card-render.test.tsx`
 *      counts those to prove seven figures produce seven claims; a panel line under
 *      that class would make the count uninterpretable. This is the test that keeps
 *      that decision from being undone by a later copy-paste.
 *   2. The three rendered amounts really do add up to the entry cost the card shows,
 *      with the numbers coming from `simulate()` rather than from a hand-typed
 *      summary. A fixture whose `entryCost` was typed by hand could agree with a
 *      wrong breakdown.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const SNAPSHOT = JSON.parse(
  readFileSync(
    new URL(
      "../../../../data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as Snapshot;

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.003,
};

const OUTPUT: SimulateOutput = simulate({
  pool: SNAPSHOT.pool,
  candles: SNAPSHOT.series.day,
  params: PARAMS,
  config: CONFIG,
  now: "2026-12-03T00:00:00Z",
  resultId: "cost-panel-test",
});

const INPUT = { output: OUTPUT, params: PARAMS, snapshot: SNAPSHOT, config: CONFIG };

/** A receipt shaped like the committed fixture, so the card renders its footer. */
const RECEIPT: Receipt = {
  resultId: "cost-panel-test",
  engineVersion: "1.0.0",
  snapshotHash: SNAPSHOT.canonicalHash,
  pool: SNAPSHOT.pool.address,
  date: "2026-12-02",
  params: PARAMS,
  resultHash: "sha256:cost-panel-test",
  createdAt: "2026-12-03T00:00:00.000Z",
};

function render(): string {
  return renderToStaticMarkup(<CostPanelView panel={costPanel(INPUT)} />);
}

describe("the cost panel renders the breakdown", () => {
  it("shows a row for each of the three terms", () => {
    const html = render();

    expect(html).toContain("Configured conversion cost");
    expect(html).toContain("Slippage");
    expect(html).toContain("Gas");
  });

  it("labels the conversion row as configured, not as a pool fee", () => {
    // The amount is `config.costs.swapFee` applied to an assumed fraction. A label
    // reading "Pool fee" would claim the pool charged it.
    const html = render();

    expect(html).toContain(POOL_FEE_LABEL);
    expect(POOL_FEE_LABEL).toBe("Configured conversion cost");
  });

  it("does not display the old standalone label anywhere", () => {
    // Not a substring check on lowercase "pool fee" — the detail sentence
    // legitimately says "no pool trading fee" and the disclaimer says "not a
    // measured deposit fee". What must be gone is the capitalised row label.
    const html = render();

    expect(html).not.toContain("Pool fee");
    expect(html).not.toMatch(/cost__label">Pool fee</);
  });

  it("keeps the configured amount unchanged under the new label", () => {
    // Renaming is presentation only. The figure must still be the engine's term,
    // to the last digit, and the label change must not move it.
    const poolFee = costPanel(INPUT).components.find((part) => part.id === "pool-fee")!;
    const expected = PARAMS.size * CONFIG.costs.swapFee * PARAMS.swappedFraction;

    expect(poolFee.label).toBe(POOL_FEE_LABEL);
    expect(poolFee.amountUsd).toBeCloseTo(expected, 12);
    expect(poolFee.amountUsd).toBeCloseTo(1.25, 12);
    expect(render()).toContain("$1.25");
  });

  it("carries the required pool-fee sentence", () => {
    expect(render()).toContain("Configured conversion-rate assumption.");
  });

  it("says the displayed percentage is a configured input, not read from the pool", () => {
    expect(render()).toContain("not read from this pool");
  });

  it("says the rate is applied to the conversion fraction and position size", () => {
    const html = render();

    expect(html).toContain("conversion fraction");
    expect(html).toContain("position size");
  });

  it("denies that the term is a measured deposit, withdrawal or execution cost", () => {
    const html = render();

    expect(html).toContain("not a measured deposit fee");
    expect(html).toContain("withdrawal fee");
    expect(html).toContain("swap execution cost");
  });

  it("prints the three amounts that sum to the entry cost", () => {
    const panel = costPanel(INPUT);
    const sum = panel.components.reduce((total, part) => total + (part.amountUsd ?? 0), 0);

    expect(sum).toBeCloseTo(OUTPUT.summary.entryCost, 12);
    expect(panel.sums).toBe(true);
  });

  it("renders the combined figure the card itself prints", () => {
    const panel = costPanel(INPUT);

    // The card says `including entry/exit cost $2.72`; the panel breaks down one
    // leg and states both, so the two numbers cannot read as a contradiction.
    expect(panel.combinedUsd).toBeCloseTo(OUTPUT.summary.entryCost + OUTPUT.summary.exitCost, 12);
    expect(render()).toContain("$2.72");
  });
});

describe("the cost panel adds no assumption paragraphs", () => {
  it("emits zero `.assumption` paragraphs", () => {
    // The card's own count is seven. If this panel ever used that class, the card
    // test would start failing for a reason that has nothing to do with figures.
    expect(render().match(/class="assumption"/g)).toBeNull();
  });

  it("uses its own line class instead", () => {
    expect(render()).toContain('class="cost__line"');
  });

  it("is actually mounted in the card, not merely renderable", () => {
    // A panel that renders correctly in isolation but is never mounted passes every
    // other test in this file. This asserts the heading reaches the card's output.
    const card = renderToStaticMarkup(
      <ResultCard
        output={OUTPUT}
        receipt={RECEIPT}
        snapshot={SNAPSHOT}
        params={PARAMS}
        resolution={{ kind: "unavailable", reason: "no-hourly-series" }}
        venues={{ status: "loading" }}
        diagnosis={null}
        feeAudit={{ status: "loading" }}
        exitDependency={{ status: "not-recorded" }}
        wrapperBasis={{ status: "not-recorded" }}
        hours={{ kind: "unavailable", reason: "no-hourly-series" }}
      />,
    );

    expect(card).toContain("Entry cost breakdown");
    expect(card).toContain("Configured conversion-rate assumption.");
    // And the card's own figure count is still exactly seven.
    expect(card.match(/<p class="assumption">/g)).toHaveLength(7);
  });
});

describe("the cost panel discloses the model's assumptions", () => {
  it("says entry and exit are the same expression", () => {
    expect(render()).toContain("same expression");
  });

  it("says a rebalance is range-exit transitions with two conversion legs", () => {
    const html = render();

    expect(html).toContain("range-exit transitions");
    expect(html).toContain("two conversion legs");
  });

  it("says the estimate is neither calibrated nor universally accurate", () => {
    expect(render()).toContain("neither calibrated nor universally accurate");
  });

  it("says self-rebate is excluded and conditional on the route", () => {
    const html = render();

    expect(html).toContain("Self-rebate");
    expect(html).toContain("excluded");
    expect(html).toContain("routes through that pool");
  });

  it("names the venues that charge no deposit fee and the Meteora exception", () => {
    const html = render();

    expect(html).toContain("Orca");
    expect(html).toContain("Meteora");
    expect(html).toContain("composition fee");
  });
});

describe("the pool's tier is resolved without echoing the user's input", () => {
  it("classifies this pool's tier as venue-typical, not measured", () => {
    // The snapshot records `feeTier: null` for this Raydium pool, so the only
    // available value is `config.feeTier.dexDefaults["raydium-clmm"]` — a table
    // value for the venue, which must never be rendered as a pool measurement.
    const tier = poolTierOf(INPUT);

    expect(tier.kind).toBe("venue-typical");
    expect(tier).not.toHaveProperty("source");
  });

  it("never reports the user's own fee tier as the pool's", () => {
    // `params.feeTier` is 0.003 here while the venue table says 0.0025. If the
    // panel ever consulted params, this would be the value that leaked.
    const tier = poolTierOf(INPUT);

    expect(tier).not.toEqual({ kind: "measured", value: PARAMS.feeTier });
    expect(tier).not.toEqual({ kind: "venue-typical", value: PARAMS.feeTier });
  });

  it("renders the venue-typical tier as a reference that is not verified", () => {
    const html = render();

    expect(html).toContain("venue-typical reference");
    expect(html).toContain("not verified for this pool");
    expect(html).toContain("not confirmation of this pool");
    expect(html).not.toMatch(/the pool tier/);
    expect(html).not.toMatch(/is measured/);
  });

  it("never presents the venue reference as a verified pool-specific tier", () => {
    // The config's `dexDefaults["raydium-clmm"]` is 0.0025 and the snapshot recorded
    // `feeTier: null`. A sentence saying the pool charges 0.25% would therefore be
    // an invention, however plausible the number.
    const html = render();

    expect(html).toContain("separate information");
    expect(html).not.toMatch(/this pool charges/i);
    expect(html).not.toMatch(/the pool's (actual )?tier is/i);
  });

  it("reports the charged rate as the configured one", () => {
    // A24a is presentation only: the engine still charges `config.costs.swapFee`,
    // and the panel must describe that run rather than the one A24b would produce.
    const poolFee = costPanel(INPUT).components.find((part) => part.id === "pool-fee")!;
    const expected = PARAMS.size * CONFIG.costs.swapFee * PARAMS.swappedFraction;

    expect(poolFee.amountUsd).toBeCloseTo(expected, 12);
    expect(CONFIG.costs.swapFee).not.toBe(PARAMS.feeTier);
  });

  it("ties the displayed percentage to config.costs.swapFee, not to params.feeTier", () => {
    // The card prints `0.25%`. `params.feeTier` is `0.003`, so if the sentence were
    // reading the receipt parameter the number would be `0.30%`.
    const poolFee = costPanel(INPUT).components.find((part) => part.id === "pool-fee")!;

    expect(poolFee.detail).toContain("0.25%");
    expect(poolFee.detail).not.toContain("0.30%");
  });

  it("changes the displayed rate when config.costs.swapFee changes, and not otherwise", () => {
    // Independence, proved end-to-end rather than at the formatter: a config with a
    // different `swapFee` moves the printed rate; a config with a different venue
    // table moves only the reference clause. The two live in different segments of
    // the sentence, so the segments are compared rather than the whole string — the
    // reference value legitimately appears in the row either way.
    const rateMoved = costPanel({
      ...INPUT,
      config: { ...CONFIG, costs: { ...CONFIG.costs, swapFee: 0.004 } },
    });
    const referenceMoved = costPanel({
      ...INPUT,
      config: {
        ...CONFIG,
        feeTier: {
          ...CONFIG.feeTier,
          dexDefaults: { ...CONFIG.feeTier.dexDefaults, "raydium-clmm": 0.004 },
        },
      },
    });

    /** The `rate applied to fraction on size` segment, which is the charged part. */
    const appliedSegment = (panel: typeof rateMoved) =>
      panel.components.find((part) => part.id === "pool-fee")!.detail.split(" \u00b7 ")[1];

    expect(appliedSegment(rateMoved)).toContain("0.40%");
    expect(appliedSegment(rateMoved)).not.toContain("0.25%");
    // The venue table changed, so the charged segment must be untouched.
    expect(appliedSegment(referenceMoved)).toContain("0.25%");
    expect(appliedSegment(referenceMoved)).not.toContain("0.40%");
  });
});

describe("the panel does not disturb the engine's numbers", () => {
  it("reproduces the fixture's entry cost unchanged", () => {
    // A guard against a future edit that "fixes" the breakdown by changing the
    // simulation instead of the presentation.
    expect(OUTPUT.summary.entryCost).toBe(1.3595010389298052);
    expect(OUTPUT.summary.exitCost).toBe(1.3595010389298052);
  });

  it("derives its slippage from the same function the card's cost line uses", () => {
    const panel = costPanel(INPUT);
    const slippage = panel.components.find((part) => part.id === "slippage")!;

    expect(slippage.amountUsd).toBeCloseTo(PARAMS.size * slippageUsed(INPUT)!, 12);
  });
});
