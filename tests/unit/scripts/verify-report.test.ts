import { describe, it, expect } from "vitest";

import {
  compareChain,
  compareReceipt,
  renderChain,
  renderReport,
} from "../../../scripts/lib/verify-report.mjs";

/**
 * The verifier's judgements, tested without spawning a process.
 *
 * ## Why the landing-time check has its own cases
 *
 * It is the only part of the chain check that makes the memo evidence rather
 * than a lookup. A signature copied from an unrelated transaction would name a
 * hash that matches while proving nothing about this receipt; requiring the
 * memo to have landed at or after `createdAt` is what rules that out. It is also
 * the check most likely to be wrong in a way no smoke test notices, because on
 * the happy path the memo is always newer.
 */

const HASH = "sha256:43647584bbb48372230e46ffc2b14f49f9396b25669362897096cdcb113caa45";
const CREATED_AT = "2026-12-03T00:00:00.000Z";
const CREATED_SECONDS = Date.parse(CREATED_AT) / 1000;

const RECEIPT = {
  resultId: "receipt-sample-2026-12-03",
  engineVersion: "1.0.0",
  snapshotHash: "sha256:aaaa",
  pool: "pool",
  date: "2026-12-02",
  resultHash: HASH,
  createdAt: CREATED_AT,
};

const CONFIG = { version: "1.0.0" };

function memoChain(overrides = {}) {
  return {
    kind: "memo",
    memoText: `ambang:v1:${RECEIPT.resultId}:${HASH}`,
    ref: { resultId: RECEIPT.resultId, resultHash: HASH },
    blockTime: CREATED_SECONDS + 60,
    slot: 1,
    ...overrides,
  };
}

describe("compareReceipt", () => {
  const clean = {
    receipt: RECEIPT,
    config: CONFIG,
    actualSnapshotHash: RECEIPT.snapshotHash,
    snapshotOk: true,
    rebuilt: { kind: "recomputed", shape: "legacy", resultHash: HASH },
  } as const;

  it("returns no findings when everything agrees", () => {
    expect(compareReceipt(clean)).toEqual([]);
  });

  it("names an edited snapshot separately from a mis-named one", () => {
    // Two failures that look similar and are not: one file was tampered with,
    // the other receipt points at a file it never read.
    expect(compareReceipt({ ...clean, snapshotOk: false })).toHaveLength(1);
    expect(compareReceipt({ ...clean, actualSnapshotHash: "sha256:bbbb" })).toHaveLength(1);
    expect(compareReceipt({ ...clean, snapshotOk: false, actualSnapshotHash: "sha256:bbbb" })).toHaveLength(2);
  });

  it("names a version drift, because an old engine is a different computation", () => {
    const findings = compareReceipt({ ...clean, config: { version: "2.0.0" } });

    expect(findings[0]).toContain("engineVersion");
  });

  it("reports a differing resultHash last, as the summary of the rest", () => {
    const findings = compareReceipt({
      ...clean,
      rebuilt: { kind: "recomputed", shape: "legacy", resultHash: "sha256:cccc" },
    });

    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain("resultHash differs");
  });

  it("reports an unreadable shape once, instead of a bogus hash mismatch too", () => {
    // A malformed receipt has no computed hash. Comparing against an empty string
    // would add a second finding that says nothing a reader can act on.
    const findings = compareReceipt({
      ...clean,
      rebuilt: { kind: "malformed", problems: ["v2-missing-authorization"] },
    });

    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain("v2-missing-authorization");
    expect(findings[0]).not.toContain("resultHash differs");
  });
});

describe("compareChain", () => {
  it("accepts a memo that matches and landed after the receipt was written", () => {
    expect(compareChain({ receipt: RECEIPT, chain: memoChain() })).toEqual([]);
  });

  it("treats a transaction with no Ambang memo as a finding", () => {
    const findings = compareChain({ receipt: RECEIPT, chain: { kind: "not-ours", memos: ["gm"] } });

    expect(findings[0]).toContain("no Ambang memo");
  });

  it("treats an unparseable Ambang memo as a finding, quoting the text", () => {
    const findings = compareChain({
      receipt: RECEIPT,
      chain: { kind: "malformed-memo", memoText: "ambang:v1:only-an-id" },
    });

    expect(findings[0]).toContain("does not parse");
    expect(findings[0]).toContain("ambang:v1:only-an-id");
  });

  it("names a resultId mismatch", () => {
    const findings = compareChain({
      receipt: RECEIPT,
      chain: memoChain({ ref: { resultId: "other", resultHash: HASH } }),
    });

    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain("other");
  });

  it("names a resultHash mismatch", () => {
    const findings = compareChain({
      receipt: RECEIPT,
      chain: memoChain({ ref: { resultId: RECEIPT.resultId, resultHash: "sha256:dddd" } }),
    });

    expect(findings[0]).toContain("resultHash");
  });

  it("rejects a memo that landed before the receipt existed", () => {
    // The case a copied signature would produce: the right hash, stamped first.
    const findings = compareChain({
      receipt: RECEIPT,
      chain: memoChain({ blockTime: CREATED_SECONDS - 3_600 }),
    });

    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain("before the receipt's createdAt");
  });

  it("accepts a memo that landed in the same second as the receipt", () => {
    // `createdAt` comes from the app and `blockTime` from the cluster; a
    // one-second tie is not evidence of anything.
    expect(
      compareChain({ receipt: RECEIPT, chain: memoChain({ blockTime: CREATED_SECONDS }) }),
    ).toEqual([]);
  });

  it("does not invent a verdict when the transaction has no blockTime", () => {
    // A missing number is not a failed check. Reporting it as one would make the
    // verifier disagree with a receipt it has no evidence about.
    expect(
      compareChain({ receipt: RECEIPT, chain: memoChain({ blockTime: null }) }),
    ).toEqual([]);
  });

  it("does not invent a verdict when the receipt's createdAt cannot be parsed", () => {
    expect(
      compareChain({
        receipt: { ...RECEIPT, createdAt: "not a date" },
        chain: memoChain({ blockTime: CREATED_SECONDS - 3_600 }),
      }),
    ).toEqual([]);
  });

  it("returns nothing for the undecided kinds, which the caller must handle", () => {
    expect(compareChain({ receipt: RECEIPT, chain: { kind: "unreachable", reason: "x" } })).toEqual([]);
    expect(compareChain({ receipt: RECEIPT, chain: { kind: "no-transaction" } })).toEqual([]);
  });
});

describe("renderReport", () => {
  const base = {
    receipt: RECEIPT,
    config: CONFIG,
    actualSnapshotHash: RECEIPT.snapshotHash,
    rebuilt: { kind: "recomputed", shape: "legacy", resultHash: HASH },
    shape: "legacy",
  } as const;

  it("prints both hashes and a verdict a reader can grep", () => {
    const text = renderReport({ ...base, findings: [] }).join("\n");

    expect(text).toContain("MATCH");
    expect(text).toContain(RECEIPT.snapshotHash);
    expect(text).toContain(HASH);
  });

  it("names the contract the receipt was issued under", () => {
    // A reader holding a receipt needs to know which payload it hashes over. Without
    // the marker on screen, `legacy` and `v2` receipts look identical in the report.
    const legacy = renderReport({ ...base, findings: [] }).join("\n");
    const v2 = renderReport({ ...base, shape: "v2", findings: [] }).join("\n");

    expect(legacy).toContain("shape");
    expect(legacy).toContain("legacy");
    expect(v2).toContain("v2");
  });

  it("says the shape was unreadable rather than printing an empty hash", () => {
    const text = renderReport({
      ...base,
      rebuilt: { kind: "malformed", problems: ["v2-missing-authorization"] },
      findings: ["receipt shape is unusable: v2-missing-authorization."],
    }).join("\n");

    expect(text).toContain("unreadable receipt shape");
    expect(text).toContain("MISMATCH");
  });

  it("prints each finding under the verdict", () => {
    const lines = renderReport({ ...base, findings: ["something is wrong"] });

    expect(lines.at(-1)).toContain("something is wrong");
    expect(lines.join("\n")).toContain("MISMATCH");
  });

  it("still says it makes no network calls, because that stays true by default", () => {
    expect(renderReport({ ...base, findings: [] })[0]).toContain("offline");
  });

  it("does not claim to be offline when a chain check was requested", () => {
    // The header used to say "no network" unconditionally, which became a false
    // claim the moment `--signature` existed.
    const text = renderReport({ ...base, findings: [], online: true })[0]!;

    expect(text).toContain("chain check");
    expect(text).not.toContain("no network");
  });
});

describe("renderReport: the P6 legacy label and the P3 pin verdict", () => {
  const base = {
    receipt: RECEIPT,
    config: CONFIG,
    actualSnapshotHash: RECEIPT.snapshotHash,
    rebuilt: { kind: "recomputed", shape: "legacy", resultHash: HASH },
    shape: "legacy",
    findings: [],
  } as const;

  it("labels a legacy receipt as historical, so it is not read as a current result", () => {
    // P6. A bare `shape legacy` line is easy to read past; the banner says what the
    // receipt is and, just as importantly, what it does not claim.
    const text = renderReport({ ...base, pin: { kind: "pinned" } }).join("\n");

    expect(text).toContain("LEGACY RECEIPT");
    expect(text).toContain("no pool authorization is claimed");
  });

  it("does not label a v2 receipt as legacy", () => {
    // The banner must not appear on a receipt that carries an authorization, or the label
    // would become noise and stop meaning anything.
    const text = renderReport({ ...base, shape: "v2", pin: { kind: "not-legacy" } }).join("\n");

    expect(text).not.toContain("LEGACY RECEIPT");
  });

  it("prints the pinned verdict", () => {
    const text = renderReport({ ...base, pin: { kind: "pinned" } }).join("\n");

    expect(text).toContain("pin           pinned");
    expect(text).toContain("in the committed pin set");
  });

  it("says an unpinned legacy receipt is not accepted", () => {
    const text = renderReport({
      ...base,
      pin: { kind: "unpinned", reason: "legacy-receipt-unpinned:sha256:abcd" },
      findings: ["legacy receipt is not in the committed pin set."],
    }).join("\n");

    expect(text).toContain("NOT in the committed pin set");
    expect(text).toContain("legacy-receipt-unpinned:sha256:abcd");
    expect(text).toContain("MISMATCH");
  });

  it("prints no pin line for a receipt the pin rule does not apply to", () => {
    const text = renderReport({ ...base, pin: { kind: "not-legacy" } }).join("\n");

    expect(text).not.toContain("pin           ");
  });
});

describe("renderChain", () => {
  it("prints the memo, the slot and the landing time when it found one", () => {
    const text = renderChain(memoChain(), []).join("\n");

    expect(text).toContain("CHAIN MATCH");
    expect(text).toContain(RECEIPT.resultId);
    expect(text).toContain("slot");
  });

  it("says UNDECIDED, not MISMATCH, when the RPC could not be asked", () => {
    // The distinction the exit code depends on: an outage is not a finding.
    const text = renderChain({ kind: "unreachable", reason: "RPC request timed out." }, []).join("\n");

    expect(text).toContain("UNDECIDED");
    expect(text).not.toContain("MISMATCH");
  });

  it("says UNDECIDED for a signature the cluster has never seen", () => {
    const text = renderChain({ kind: "no-transaction" }, []).join("\n");

    expect(text).toContain("UNDECIDED");
    expect(text).not.toContain("MISMATCH");
  });

  it("counts the instructions it looked through when there was no memo", () => {
    const text = renderChain({ kind: "not-ours", memos: ["gm", "hello"] }, []).join("\n");

    expect(text).toContain("2 instructions");
  });
});
