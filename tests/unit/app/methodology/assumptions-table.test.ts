import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { assumptions } from "../../../../app/src/pages/methodology/assumptions-table.js";
import { GATE_FACTS } from "../../../../app/src/pages/methodology/gate-facts.js";
import { parseConfig } from "../../../../config/parse-config.js";
import type { AmbangConfig } from "../../../../core/types/config.js";

/**
 * The assumption table.
 *
 * Three claims matter here, and none of them is about markup. Every row must answer
 * *why* and *what if it is wrong*; the numbers quoted must be the configured ones so
 * the table cannot publish a band factor the engine no longer uses; and two rows must
 * contradict the brief where the brief is wrong, because the page has to agree with
 * the engine rather than with the document that commissioned it.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

const INPUT = {
  tvlBand: CONFIG.tvlBand,
  slippageCap: CONFIG.costs.slippageCap,
} as const;

const ROWS = assumptions(INPUT);

function row(id: string) {
  const found = ROWS.find((candidate) => candidate.id === id);

  expect(found, `expected an assumption with id ${id}`).toBeDefined();
  return found!;
}

describe("the shape of the table", () => {
  it("publishes every row with an id, a statement, a reason and a consequence", () => {
    expect(ROWS.length).toBeGreaterThanOrEqual(6);

    for (const item of ROWS) {
      expect(item.id.length).toBeGreaterThan(0);
      expect(item.assumption.length).toBeGreaterThan(0);
      expect(item.why.length).toBeGreaterThan(0);
      expect(item.consequence.length).toBeGreaterThan(0);
    }
  });

  it("uses unique ids, so a row cannot silently replace another", () => {
    const ids = ROWS.map((item) => item.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("names what forces each assumption rather than calling it a choice", () => {
    // Most rows point at the data source or the model. The entry-price rule is the
    // exception: it is forced by the *question*, not by an API, so its reason argues
    // from what a range that excluded its own entry could not answer.
    for (const item of ROWS) {
      expect(item.why).toMatch(/API|OHLCV|Coingecko|candle|pool|quote|reserve|router|TVL|question/);
    }
  });
});

describe("the TVL assumption", () => {
  const tvl = row("tvl-constant");

  it("states that there is no TVL history, which is why the band exists", () => {
    expect(tvl.why).toContain("reserve_in_usd");
    expect(tvl.why).toContain("no TVL history");
  });

  it("quotes the configured band factors", () => {
    expect(tvl.consequence).toContain(`${CONFIG.tvlBand.lowFactor}×`);
    expect(tvl.consequence).toContain(`${CONFIG.tvlBand.highFactor}×`);
  });
});

describe("the fee-tier assumption", () => {
  const fee = row("fee-tier");

  it("quotes the measured gate fact, not a rounded version of it", () => {
    expect(fee.why).toContain(`${GATE_FACTS.feePoolsSampled}`);
    expect(fee.why).toContain(`${GATE_FACTS.feeDexesSampled} DEXes`);
  });

  it("says the tier is a typical tier for the venue rather than a DEX default", () => {
    // No venue here publishes one tier for all pools: Raydium CLMM has four, Orca
    // nine, PancakeSwap v3 on Solana seventeen. "Default" would be a fiction.
    expect(fee.assumption).toContain("typical tier for the venue");
    expect(fee.assumption).not.toMatch(/DEX default/i);
  });
});

describe("the share assumption contradicts the brief", () => {
  const share = row("all-tvl-active");

  it("says the fee is conservative, not an upper bound", () => {
    // `docs/brief/04-features.md` calls the CLMM share an upper bound. It is the
    // opposite: reserve_in_usd includes idle capital, so dividing by it understates
    // the share. The page must agree with `share-of-pool.ts`.
    expect(share.consequence).toContain("conservative");
    expect(share.consequence).toContain("not an upper bound");
    expect(share.consequence).not.toMatch(/upper bound on the fee(?!,)/);
  });
});

describe("the slippage assumption", () => {
  const slippage = row("slippage-model");

  it("quotes the configured cap as a percentage of the position", () => {
    expect(slippage.consequence).toContain("5%");
  });

  it("says the estimate understates a large position, which is the direction of the error", () => {
    expect(slippage.consequence).toContain("Larger positions pay more");
  });
});

describe("the history-depth assumption", () => {
  const depth = row("history-depth");

  it("quotes the two measured depths from the gates", () => {
    expect(depth.why).toContain(`${GATE_FACTS.bestDepthDays}`);
    expect(depth.why).toContain(`${GATE_FACTS.typicalDepthDays}`);
  });

  it("refuses the multi-year claim rather than softening it", () => {
    expect(depth.consequence).toContain("multi-year");
  });
});

describe("the entry-centred assumption", () => {
  const entry = row("entry-centred");

  it("states that the range is centred on the entry price", () => {
    expect(entry.assumption).toContain("entry price");
    expect(entry.assumption).toContain("not on today's price");
  });
});

describe("the wording", () => {
  it("is English throughout, with no Indonesian surface text", () => {
    const text = ROWS.map((item) => `${item.assumption} ${item.why} ${item.consequence}`).join(" ");

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah", "bukan", "jika", "kenapa"]) {
      expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });

  it("never claims a figure is exact when it is an estimate", () => {
    for (const item of ROWS) {
      expect(item.consequence).not.toMatch(/\bguaranteed\b/i);
    }
  });
});
