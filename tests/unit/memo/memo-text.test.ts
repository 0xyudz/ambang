import { describe, it, expect } from "vitest";

import {
  MEMO_HASH_PATTERN,
  formatMemoText,
  parseMemoText,
} from "../../../core/memo/memo-text.js";
import type { MemoRef } from "../../../core/memo/memo-text.js";

/**
 * The memo is the only part of the receipt that lives on a public chain, and it
 * cannot be edited after it lands.
 *
 * ## Why this file is separate from `tests/unit/adapters/memo-text.test.ts`
 *
 * The format and the parser moved from `adapters/solana/memo.ts` into `core/`
 * because the offline verifier needs to read a memo and cannot import an
 * adapter. The two halves now have different reasons to change: this file pins
 * the *format*, and the adapter's test pins the *byte limit* and the round-trip
 * refusal that only matter when a transaction is about to be sent.
 *
 * ## The case that matters most
 *
 * `resultHash` contains a colon (`sha256:`), so the naive
 * `text.split(":").at(-1)` returns only the hex and loses the tag. Every test
 * below that puts a colon somewhere unusual is checking that the parser finds
 * the hash from the right.
 */

const PREFIX = "ambang:v1";
const HASH = "sha256:43647584bbb48372230e46ffc2b14f49f9396b25669362897096cdcb113caa45";
const SAMPLE: MemoRef = {
  resultId: "receipt-sample-2026-12-03",
  resultHash: HASH,
};

describe("formatMemoText", () => {
  it("writes the versioned format exactly", () => {
    expect(formatMemoText(SAMPLE, PREFIX)).toBe(`${PREFIX}:${SAMPLE.resultId}:${HASH}`);
  });

  it("puts the tagged hash last, so the hex is the final colon-separated token", () => {
    const text = formatMemoText(SAMPLE, PREFIX);

    expect(text.endsWith(`:${HASH}`)).toBe(true);
    expect(text.split(":").at(-1)).toBe(HASH.slice("sha256:".length));
  });

  it("does not validate, because a formatter that repaired input would hide the bug", () => {
    // The adapter's round-trip check is what refuses this; the formatter's job is
    // to write exactly what it was given so that check has something to catch.
    expect(formatMemoText({ resultId: "", resultHash: "nope" }, PREFIX)).toBe(`${PREFIX}::nope`);
  });
});

describe("parseMemoText", () => {
  it("round-trips both fields", () => {
    expect(parseMemoText(formatMemoText(SAMPLE, PREFIX), PREFIX)).toEqual(SAMPLE);
  });

  it("allows colons in the resultId", () => {
    const ref = { ...SAMPLE, resultId: "run:2026-12-03:alpha" };

    expect(parseMemoText(formatMemoText(ref, PREFIX), PREFIX)).toEqual(ref);
  });

  it("finds the last hash marker, not the first", () => {
    // A resultId is allowed to contain the marker text itself; only the last
    // occurrence belongs to the hash.
    const ref = { ...SAMPLE, resultId: "a:sha256:b" };

    expect(parseMemoText(formatMemoText(ref, PREFIX), PREFIX)).toEqual(ref);
  });

  it("returns null for a different prefix", () => {
    expect(parseMemoText(formatMemoText(SAMPLE, PREFIX), "other:v1")).toBeNull();
  });

  it("returns null for a prefix that is only a prefix of the memo's own", () => {
    // `ambang:v1` must not accept `ambang:v10:...`, which is why the comparison
    // includes the trailing colon rather than stopping at `startsWith(prefix)`.
    expect(parseMemoText(`ambang:v10:${SAMPLE.resultId}:${HASH}`, PREFIX)).toBeNull();
  });

  it("returns null when the hash marker is missing", () => {
    const untagged = `${PREFIX}:${SAMPLE.resultId}:${HASH.slice("sha256:".length)}`;

    expect(parseMemoText(untagged, PREFIX)).toBeNull();
  });

  it("returns null for uppercase hex, which the writer never produces", () => {
    expect(parseMemoText(`${PREFIX}:${SAMPLE.resultId}:sha256:${"A".repeat(64)}`, PREFIX)).toBeNull();
  });

  it("returns null for a truncated hash", () => {
    expect(parseMemoText(`${PREFIX}:${SAMPLE.resultId}:sha256:${"a".repeat(63)}`, PREFIX)).toBeNull();
  });

  it("returns null for an empty resultId, which the writer refuses to send", () => {
    expect(parseMemoText(`${PREFIX}::${HASH}`, PREFIX)).toBeNull();
  });

  it("returns null for a memo that is not ours", () => {
    expect(parseMemoText("hello world", PREFIX)).toBeNull();
  });

  it("returns null for empty text rather than throwing", () => {
    // A transaction may carry a memo belonging to another application, and "not
    // ours" is an ordinary answer for a reader scanning history.
    expect(parseMemoText("", PREFIX)).toBeNull();
  });
});

describe("MEMO_HASH_PATTERN", () => {
  it("accepts the tagged digest the engine produces", () => {
    expect(MEMO_HASH_PATTERN.test(HASH)).toBe(true);
  });

  it("rejects a digest without its tag", () => {
    expect(MEMO_HASH_PATTERN.test(HASH.slice("sha256:".length))).toBe(false);
  });
});
