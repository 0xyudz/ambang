import { describe, it, expect } from "vitest";

import { buildMemoText } from "../../../adapters/solana/memo.js";
import type { ReceiptRef } from "../../../adapters/solana/memo.js";
import { parseMemoText } from "../../../core/memo/memo-text.js";

/**
 * The adapter's half of the memo: the Solana byte limit and the refusal to send
 * something that cannot be read back.
 *
 * ## Why the parser is imported from `core/` here
 *
 * The format and the parser live in `core/memo/memo-text.ts` because the offline
 * verifier reads memos and cannot import an adapter. This test still exercises
 * the round-trip, but it does so with the same parser the verifier uses — which
 * is the point: `buildMemoText` must produce text that the *verifier's* parser
 * accepts, not text that a private copy happens to accept.
 *
 * `tests/unit/memo/memo-text.test.ts` pins the format itself. This file pins what
 * only matters when a transaction is about to be signed: 566 bytes, and a
 * refusal before the send rather than a permanent on-chain dead end.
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

  it("counts bytes, not characters, so a multi-byte id is not undercounted", () => {
    // `resultId` is an id, not prose, but the limit is enforced in bytes and a
    // character count would let a 200-character id of 3-byte code points through.
    const emoji = "🌊".repeat(200);

    expect(() => buildMemoText({ ...SAMPLE, resultId: emoji }, PREFIX)).toThrow(
      /over the 566-byte limit/,
    );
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

  it("produces text the verifier's parser accepts", () => {
    // The cross-module claim: the writer in `adapters/` and the reader in
    // `scripts/verify.mjs` share one parser, so this cannot silently diverge.
    expect(parseMemoText(buildMemoText(SAMPLE, PREFIX), PREFIX)).toEqual(SAMPLE);
  });
});
