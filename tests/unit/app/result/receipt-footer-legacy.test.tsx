import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ReceiptFooter, isLegacyReceipt } from "../../../../app/src/pages/result/ReceiptFooter.js";
import type { Receipt } from "../../../../application/build-receipt.js";

/**
 * P6: a legacy receipt is not rendered as a current verified result.
 *
 * ## Why this is asserted at the DOM level
 *
 * The label's *existence* in the source is not the guarantee. P6 says the UI must not
 * present a legacy receipt as a current result, and that is a claim about what a reader
 * sees. Rendering the footer and asserting on the markup is the only form of the test
 * that fails when the label is defined and never mounted — which is exactly the mistake
 * a later refactor makes.
 *
 * ## What is not claimed
 *
 * That a legacy receipt's numbers are wrong. A pinned legacy receipt recomputes exactly;
 * the label says it carries no *classification*, which is true of every legacy receipt and
 * false of every v2 one. The distinction is the whole of P6.
 */

/** A receipt with the v2 shape: `schema` plus an authorization. */
const V2 = {
  schema: "receipt/v2",
  resultId: "receipt-v2",
  engineVersion: "1.0.0",
  snapshotHash: `sha256:${"a".repeat(64)}`,
  pool: "pool",
  date: "2026-12-02",
  params: {
    size: 1000,
    widthPct: 10,
    lookbackDays: 90,
    model: "clmm",
    includeCosts: true,
    gasUsd: 0.02,
    swappedFraction: 0.5,
    feeTier: 0.003,
  },
  resultHash: `sha256:${"b".repeat(64)}`,
  createdAt: "2026-12-03T00:00:00.000Z",
  authorization: {
    mechanismId: "m",
    family: "clmm",
    registryVersion: "1.0.0",
    registryHash: `sha256:${"c".repeat(64)}`,
    classifiedAsOf: "2026-12-03T00:00:00.000Z",
  },
} as unknown as Receipt;

/** The same receipt with `schema` and `authorization` removed: the legacy shape. */
const LEGACY = (() => {
  const copy: Record<string, unknown> = { ...V2 };
  delete copy.schema;
  delete copy.authorization;

  return copy as unknown as Receipt;
})();

describe("isLegacyReceipt", () => {
  it("reports a receipt with no schema as legacy", () => {
    expect(isLegacyReceipt(LEGACY)).toBe(true);
  });

  it("reports a v2 receipt as not legacy", () => {
    expect(isLegacyReceipt(V2)).toBe(false);
  });
});

describe("the receipt footer labels a legacy receipt", () => {
  it("renders the legacy note", () => {
    const html = renderToStaticMarkup(<ReceiptFooter receipt={LEGACY} />);

    expect(html).toContain("Legacy receipt");
    expect(html).toContain("carries no authorization");
  });

  it("marks the note as a note for assistive technology", () => {
    const html = renderToStaticMarkup(<ReceiptFooter receipt={LEGACY} />);

    expect(html).toContain('role="note"');
    expect(html).toContain("receipt__note--legacy");
  });

  it("does not label a v2 receipt", () => {
    // The control that keeps the label meaningful. If the note appeared on every
    // receipt it would become decoration, and a reader would stop reading it.
    const html = renderToStaticMarkup(<ReceiptFooter receipt={V2} />);

    expect(html).not.toContain("Legacy receipt");
    expect(html).not.toContain("receipt__note--legacy");
  });

  it("still renders the verify command for a legacy receipt", () => {
    // P6 says label it, not remove it. A pinned legacy receipt genuinely verifies, and
    // the replay path has to keep working.
    const html = renderToStaticMarkup(<ReceiptFooter receipt={LEGACY} />);

    expect(html).toContain("verify");
    expect(html).toContain(LEGACY.resultId);
  });
});
