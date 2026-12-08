import { describe, it, expect } from "vitest";

import {
  readError,
  verifyPoolPayload,
  verifySearchPayload,
} from "../../../app/src/state/market-shape.js";

/**
 * The wire-format guard, which is what stands between a network boundary and a
 * component that dereferences fields.
 *
 * A cast would make every case below a runtime crash or, worse, an `undefined`
 * rendered as a figure. The payloads here are built to be *nearly* right on
 * purpose: a record missing only its freshness is the shape a partial deployment
 * or a renamed field actually produces.
 */

const ADDRESS = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

/** A minimal record the guard should accept. */
function record(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    origin: "live",
    network: "solana",
    poolAddress: ADDRESS,
    poolId: null,
    name: { present: true, value: "SOL / USDC" },
    dex: { present: true, value: "raydium-clmm" },
    baseToken: { present: false, reason: "not requested" },
    quoteToken: { present: false, reason: "not requested" },
    priceUsd: { present: true, value: "60.84" },
    liquidityUsd: { present: true, value: "4746332.0851" },
    volumeUsd24h: { present: true, value: "17921763.85" },
    fdvUsd: { present: false, reason: "not reported" },
    marketCapUsd: { present: false, reason: "not reported" },
    poolCreatedAt: { present: true, value: "2026-05-01T00:00:00Z" },
    poolFeePercentage: { present: false, reason: "pool_fee_percentage was null" },
    tradeActivity: { present: false, reason: "not reported" },
    ohlcv: { present: false, reason: "not requested" },
    trades: { present: false, reason: "not requested" },
    freshness: { status: "fresh", ageMs: 1_000, reason: null },
    completeness: { status: "complete", reason: null, pages: 1 },
    provenance: [],
    ...overrides,
  };
}

function envelope(data: unknown, origin = "live"): unknown {
  return { ok: true, origin, data };
}

describe("verifyPoolPayload", () => {
  it("accepts a well-formed live payload", () => {
    const result = verifyPoolPayload(envelope(record()));

    expect(result.ok).toBe(true);
    expect(result.ok ? result.origin : "").toBe("live");
  });

  it("preserves cached-live as cached-live", () => {
    const result = verifyPoolPayload(envelope(record({ origin: "cached-live" }), "cached-live"));

    expect(result.ok ? result.origin : "").toBe("cached-live");
  });

  it("refuses a payload with no freshness, rather than rendering an unknown age", () => {
    const result = verifyPoolPayload(envelope(record({ freshness: undefined })));

    expect(result.ok).toBe(false);
  });

  it("refuses a payload with no completeness verdict", () => {
    expect(verifyPoolPayload(envelope(record({ completeness: undefined }))).ok).toBe(false);
  });

  it("refuses an unrecognised origin", () => {
    expect(verifyPoolPayload(envelope(record(), "live-ish")).ok).toBe(false);
  });

  it("refuses a record whose address is missing", () => {
    expect(verifyPoolPayload(envelope(record({ poolAddress: undefined }))).ok).toBe(false);
  });

  it("refuses an Observed value with an empty reason", () => {
    const broken = record({ priceUsd: { present: false, reason: "" } });

    expect(verifyPoolPayload(envelope(broken)).ok).toBe(false);
  });

  it("accepts an absent value that carries a reason", () => {
    const absent = record({ priceUsd: { present: false, reason: "not reported by the API" } });

    expect(verifyPoolPayload(envelope(absent)).ok).toBe(true);
  });

  it("reports the bridge's own error sentence for a failed envelope", () => {
    const result = verifyPoolPayload({ ok: false, error: "No such pool." });

    expect(result.ok ? "" : result.error).toBe("No such pool.");
  });

  it("refuses a non-object body", () => {
    expect(verifyPoolPayload("<html>502</html>").ok).toBe(false);
    expect(verifyPoolPayload(null).ok).toBe(false);
  });
});

describe("verifySearchPayload", () => {
  it("accepts records beside a completeness verdict", () => {
    const data = {
      records: [record()],
      completeness: { status: "incomplete", reason: "ceiling", pages: 2 },
    };
    const result = verifySearchPayload(envelope(data));

    expect(result.ok).toBe(true);
    expect(result.ok ? result.data.records.length : 0).toBe(1);
    expect(result.ok ? result.data.completeness.status : "").toBe("incomplete");
  });

  it("refuses a result set with no completeness verdict", () => {
    expect(verifySearchPayload(envelope({ records: [] })).ok).toBe(false);
  });

  it("keeps an incomplete verdict rather than normalising it to complete", () => {
    const data = {
      records: [],
      completeness: { status: "incomplete", reason: "ceiling", pages: 1 },
    };
    const result = verifySearchPayload(envelope(data));

    expect(result.ok ? result.data.completeness.status : "").toBe("incomplete");
  });

  it("drops a malformed row instead of rejecting the whole result set", () => {
    const data = {
      records: [record(), { poolAddress: "not-a-record" }],
      completeness: { status: "incomplete", reason: "ceiling", pages: 1 },
    };
    const result = verifySearchPayload(envelope(data));

    expect(result.ok ? result.data.records.length : -1).toBe(1);
  });
});

describe("readError", () => {
  it("returns the bridge's sentence", () => {
    expect(readError({ ok: false, error: "Quota spent." })).toBe("Quota spent.");
  });

  it("falls back to a sentence for a body that is not one of ours", () => {
    expect(readError("<html>")).toContain("unrecognised");
    expect(readError({ ok: false })).toContain("unrecognised");
  });
});
