import { describe, it, expect } from "vitest";

import { buildMemoText, parseMemoText } from "../../../adapters/solana/memo.js";
import type { ReceiptRef } from "../../../adapters/solana/memo.js";

/**
 * The memo is the only part of the receipt that lives on a public chain, and it
 * cannot be edited after it lands. These tests pin the format, the byte limit
 * and the parser's ability to survive the colon that `sha256:` puts inside the
 * hash — the exact place a naive split would fail.
 */

const PREFIX = "ambang:v1";
const HASH = "sha256:43647584bbb48372230e46ffc2b14f49f9396b25669362897096cdcb113caa45";
const SAMPLE: ReceiptRef = {
  resultId: "receipt-sample-2026-12-03",
  resultHash: HASH,
};

describe("buildMemoText", () => {
  it("writes the versioned format exactly", () => {
    expect(buildMemoText(SAMPLE, PREFIX)).toBe(`${PREFIX}:${SAMPLE.resultId}:${HASH}`);
  });

  it("stays under the 566-byte memo limit for realistic ids", () => {
    const bytes = new TextEncoder().encode(buildMemoText(SAMPLE, PREFIX)).length;

    expect(bytes).toBeLessThan(566);
  });

  it("puts the tagged hash at the end, so the hex is the last colon-separated token", () => {
    const text = buildMemoText(SAMPLE, PREFIX);

    expect(text.endsWith(`:${HASH}`)).toBe(true);
    expect(text.split(":").at(-1)).toBe(HASH.slice("sha256:".length));
  });

  it("refuses a resultId that pushes the memo over the byte limit", () => {
    expect(() => buildMemoText({ ...SAMPLE, resultId: "x".repeat(600) }, PREFIX)).toThrow(
      /over the 566-byte limit/,
    );
  });

  it("refuses an empty resultId, which would not parse back", () => {
    expect(() => buildMemoText({ ...SAMPLE, resultId: "" }, PREFIX)).toThrow(/round-trip/);
  });

  it("refuses an untagged or truncated hash", () => {
    expect(() => buildMemoText({ ...SAMPLE, resultHash: "43647584" }, PREFIX)).toThrow(
      /round-trip/,
    );
  });
});

describe("parseMemoText", () => {
  it("round-trips both fields", () => {
    expect(parseMemoText(buildMemoText(SAMPLE, PREFIX), PREFIX)).toEqual(SAMPLE);
  });

  it("allows colons in the resultId", () => {
    const receipt = { ...SAMPLE, resultId: "run:2026-12-03:alpha" };

    expect(parseMemoText(buildMemoText(receipt, PREFIX), PREFIX)).toEqual(receipt);
  });

  it("finds the last hash marker, not the first", () => {
    const receipt = { ...SAMPLE, resultId: "a:sha256:b" };

    expect(parseMemoText(buildMemoText(receipt, PREFIX), PREFIX)).toEqual(receipt);
  });

  it("returns null for a different prefix", () => {
    expect(parseMemoText(buildMemoText(SAMPLE, PREFIX), "other:v1")).toBeNull();
  });

  it("returns null when the hash marker is missing", () => {
    const untagged = `${PREFIX}:${SAMPLE.resultId}:${HASH.slice("sha256:".length)}`;

    expect(parseMemoText(untagged, PREFIX)).toBeNull();
  });

  it("returns null for uppercase hex, which the writer never produces", () => {
    const upper = `${PREFIX}:${SAMPLE.resultId}:sha256:${"A".repeat(64)}`;

    expect(parseMemoText(upper, PREFIX)).toBeNull();
  });

  it("returns null for an empty resultId", () => {
    expect(parseMemoText(`${PREFIX}::${HASH}`, PREFIX)).toBeNull();
  });

  it("returns null for a memo that is not ours", () => {
    expect(parseMemoText("hello world", PREFIX)).toBeNull();
  });
});
