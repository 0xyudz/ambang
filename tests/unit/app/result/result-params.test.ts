import { describe, it, expect } from "vitest";

import {
  parseResultQuery,
  resultLocation,
  resultParams,
  resultQuery,
} from "../../../../app/src/pages/result/result-params.js";
import { readFeeFraction } from "../../../../app/src/pages/configurator/param-fields.js";

/**
 * The link is the contract between the configurator and the result page.
 *
 * A result has to be linkable — the brief's trust story is that someone else can
 * open the same URL and get the same hash — so the writer and the reader have to
 * agree on every key, every unit and every rejection. These tests pin both ends
 * against each other rather than against a hand-typed string.
 *
 * The fee is the interesting one. It travels as a **fraction**, the unit
 * `SimParams` holds, and it must come back bit-identical: a fee that moved in the
 * last decimal place hashes differently, and the verifier would then tell a judge
 * that a correct run did not match.
 */

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";

function queryOf(overrides: Record<string, string> = {}): string {
  const params = new URLSearchParams({
    pool: POOL,
    date: DATE,
    size: "1000",
    width: "10",
    lookback: "90",
    fee: "0.003",
    costs: "1",
    ...overrides,
  });
  return params.toString();
}

describe("parseResultQuery", () => {
  it("reads every key the writer emits", () => {
    const parsed = parseResultQuery(queryOf());

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.request.pool).toBe(POOL);
    expect(parsed.request.date).toBe(DATE);
    expect(parsed.request.includeCosts).toBe(true);
    expect(parsed.request.values).toEqual({
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
      feeTier: 0.003,
    });
  });

  it("reads the fee as a fraction, not as percent", () => {
    // `readField("feeTier", …)` treats its input as percent and divides by 100, so
    // a fraction sent by the writer would come back a hundred times too small.
    // This is a factor-of-100 error, not a rounding one.
    const parsed = parseResultQuery(queryOf({ fee: "0.0025" }));
    if (!parsed.ok) throw new Error(parsed.reason);

    expect(parsed.request.values.feeTier).toBe(0.0025);
    expect(parsed.request.values.feeTier).not.toBe(0.0025 / 100);
  });

  it("returns every legal tier bit-identical, including the ones percent round-trips badly", () => {
    // 0.07% is the case that motivates `readFeeFraction`: `String(0.0007 * 100)`
    // is `"0.06999999999999999"`, so a percent round trip would hand the engine a
    // different double than the one the form accepted. A receipt whose fee moved in
    // the last place hashes differently, and the verifier would call a correct run
    // a mismatch.
    const tiers = ["0.0001", "0.0007", "0.0025", "0.003", "0.0031", "0.01", "0.05"];

    for (const fee of tiers) {
      const parsed = parseResultQuery(queryOf({ fee }));
      if (!parsed.ok) throw new Error(`${fee}: ${parsed.reason}`);
      expect(parsed.request.values.feeTier).toBe(Number(fee));
    }
  });

  it("agrees with the reader the form uses for the same fraction", () => {
    // Two readers, one clamp. If they disagreed, a link could name a tier the form
    // would refuse, or refuse one it would accept.
    const read = readFeeFraction("0.003");

    expect(read.error).toBeNull();
    expect(read.value).toBe(0.003);
  });

  it("reads costs=0 as costs excluded, not as a missing value", () => {
    const parsed = parseResultQuery(queryOf({ costs: "0" }));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.request.includeCosts).toBe(false);
  });

  it("refuses a missing costs flag instead of assuming costs were included", () => {
    // The flag changes what `netUsd` means. A hand-edited link that dropped it
    // would otherwise silently show a cost-free net as a real one.
    const parsed = parseResultQuery(queryOf({ costs: "" }));

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toContain("costs flag must be 1 or 0");
  });

  it("refuses a costs flag that is neither 1 nor 0", () => {
    for (const costs of ["true", "yes", "2", "-1", "0.0"]) {
      expect(parseResultQuery(queryOf({ costs })).ok).toBe(false);
    }
  });

  it("names the query key that is missing", () => {
    const parsed = parseResultQuery(queryOf({ width: "" }));

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toContain("The link's width is missing");
  });

  it("names the query key that is out of range", () => {
    const parsed = parseResultQuery(queryOf({ width: "100" }));

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toContain("The link's width is not usable");
    expect(parsed.reason).toContain("Width must be between");
  });

  it("refuses a width the engine cannot build a range from", () => {
    // `config.json` allows 100 and `computeBounds` refuses it, because a 100%
    // half-width puts the lower bound at zero. The link must refuse it too, or the
    // page would throw during render.
    expect(parseResultQuery(queryOf({ width: "100" })).ok).toBe(false);
    expect(parseResultQuery(queryOf({ width: "99" })).ok).toBe(true);
  });

  it("refuses a fee tier the form would have refused", () => {
    expect(parseResultQuery(queryOf({ fee: "0.5" })).ok).toBe(false);
    expect(parseResultQuery(queryOf({ fee: "not-a-number" })).ok).toBe(false);
    expect(parseResultQuery(queryOf({ fee: "" })).ok).toBe(false);
  });

  it("accepts a zero fee, because the configured floor is zero", () => {
    // `config.json` sets `clamps.feeTier.min` to 0, and a zero-fee pool is a real
    // thing on Solana. Rejecting it here would make the form and the link disagree.
    const parsed = parseResultQuery(queryOf({ fee: "0" }));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.request.values.feeTier).toBe(0);
  });

  it("refuses a link with no pool or no date", () => {
    const broken: readonly Record<string, string>[] = [{ pool: "" }, { date: "" }, { pool: "", date: "" }];

    for (const overrides of broken) {
      const parsed = parseResultQuery(queryOf(overrides));
      expect(parsed.ok).toBe(false);
      if (parsed.ok) return;
      expect(parsed.reason).toContain("does not name a pool and a snapshot date");
    }
  });

  it("does not silently accept an unknown key in place of a known one", () => {
    // `width` renamed to `ambang` would otherwise read as a missing width, which is
    // correct but confusing; the assertion is that the message names `width`.
    const parsed = parseResultQuery(queryOf({ width: "", ambang: "10" }));

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toContain("width");
  });
});

describe("resultParams", () => {
  const parsed = parseResultQuery(queryOf());
  if (!parsed.ok) throw new Error(parsed.reason);

  it("builds the same params the form would build", () => {
    // The fixed fields — gas price and the manual-deposit fraction — are properties
    // of the product, not of the question, so they are not in the URL and must
    // still be identical to what the form produced.
    const params = resultParams(parsed.request, "clmm");

    expect(params).toEqual({
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
      model: "clmm",
      includeCosts: true,
      gasUsd: 0.02,
      swappedFraction: 0.5,
      feeTier: 0.003,
    });
  });

  it("takes the IL model from the pool's type, not from the link", () => {
    // A hand-edited link cannot claim a CLMM pool is constant-product: the type
    // comes from the snapshot, which is the only thing that measured it.
    expect(resultParams(parsed.request, "clmm")?.model).toBe("clmm");
    expect(resultParams(parsed.request, "cp")?.model).toBe("cp");
    expect(resultParams(parsed.request, "unknown")?.model).toBe("cp");
  });

  it("carries costs=0 through to includeCosts", () => {
    const without = parseResultQuery(queryOf({ costs: "0" }));
    if (!without.ok) throw new Error(without.reason);

    expect(resultParams(without.request, "clmm")?.includeCosts).toBe(false);
  });
});

describe("resultQuery", () => {
  it("round-trips a request the writer produced", () => {
    const params = {
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
      model: "clmm" as const,
      includeCosts: true,
      gasUsd: 0.02,
      swappedFraction: 0.5,
      feeTier: 0.003,
    };

    const parsed = parseResultQuery(resultQuery({ pool: POOL, date: DATE, params }));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.request.values.feeTier).toBe(0.003);
    expect(parsed.request.values.widthPct).toBe(10);
    expect(parsed.request.includeCosts).toBe(true);
  });
});

describe("resultLocation", () => {
  it("returns the pool and the date the link names", () => {
    expect(resultLocation(parseResultQuery(queryOf()))).toEqual({ pool: POOL, date: DATE });
  });

  it("returns the link's date, never a newer one", () => {
    // The configurator loads the newest snapshot for a pool, which is right for
    // configuring today's decision and wrong here: the receipt records a date, and
    // running a newer file would print a hash for a question nobody asked. This is
    // the regression the hook exists to prevent, so it is pinned as a value.
    const parsed = parseResultQuery(queryOf({ date: "2026-01-15" }));
    const location = resultLocation(parsed);

    expect(location?.date).toBe("2026-01-15");
    expect(location?.date).not.toBe("2026-12-02");
  });

  it("keeps the pool address byte-identical, since the hash covers it", () => {
    const parsed = parseResultQuery(queryOf());
    expect(resultLocation(parsed)?.pool).toBe(POOL);
  });

  it("returns null for a link that cannot be parsed, rather than inventing a date", () => {
    // A hook cannot be called conditionally, so the page passes `null` here and
    // renders the rejection. A fallback date would fetch a file the link never
    // mentioned.
    expect(resultLocation(parseResultQuery(queryOf({ date: "" })))).toBeNull();
    expect(resultLocation(parseResultQuery(queryOf({ width: "100" })))).toBeNull();
  });
});
