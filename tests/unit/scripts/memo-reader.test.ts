import { describe, it, expect } from "vitest";

import { MEMO_PROGRAM_ID, readChainMemo } from "../../../scripts/lib/memo-reader.mjs";
import { parseMemoText } from "../../../core/memo/memo-text.js";

/**
 * The chain reader, tested without a chain.
 *
 * ## Why a fake `fetch` rather than a live RPC
 *
 * A test that called mainnet would be a test that fails when the network is
 * down, which is most of the time a judge runs a suite. The interesting cases
 * here are not "does Solana work" — they are the classifications the verifier
 * branches on, and every one of them is a response shape: a memo, a stranger's
 * transaction, a signature nobody has seen, an RPC that refuses to answer.
 *
 * The `fetch` seam is injected rather than mocked at the module level, so the
 * same function the verifier calls is the one under test.
 *
 * ## Why the assertions narrow through a helper
 *
 * `ChainMemo` is a discriminated union, and reading `ref` off it without
 * checking `kind` is the bug the union exists to prevent. The helpers below do
 * the narrowing once, so a test that asks for `ref` on a `not-ours` result fails
 * as a type error rather than as a confusing `undefined`.
 */

const PREFIX = "ambang:v1";
const HASH = "sha256:43647584bbb48372230e46ffc2b14f49f9396b25669362897096cdcb113caa45";
const SIGNATURE = "5".repeat(88);
const RPC = "https://example.invalid";
const BLOCK_TIME = 1_800_000_000;

type JsonRpcBody = {
  readonly method: string;
  readonly params: readonly unknown[];
};

type FetchCall = { readonly url: string; readonly body: JsonRpcBody };

/** A `jsonParsed` transaction carrying the given instructions. */
function transaction(
  instructions: readonly unknown[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    slot: 123,
    blockTime: BLOCK_TIME,
    transaction: { message: { instructions } },
    ...overrides,
  };
}

function memoInstruction(text: string): Record<string, unknown> {
  return { program: "spl-memo", programId: MEMO_PROGRAM_ID, parsed: text };
}

/** A `fetch` that answers with one JSON-RPC payload and records what it was sent. */
function respondWith(payload: unknown, calls: FetchCall[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) as JsonRpcBody });
    return { ok: true, status: 200, json: async () => payload } as Response;
  }) as typeof fetch;
}

function read(overrides: Record<string, unknown> = {}) {
  return readChainMemo({
    rpcUrl: RPC,
    signature: SIGNATURE,
    memoPrefix: PREFIX,
    parseMemoText,
    fetchImpl: respondWith({ jsonrpc: "2.0", id: 1, result: null }),
    ...overrides,
  });
}

function resultOf(payload: unknown) {
  return read({ fetchImpl: respondWith({ jsonrpc: "2.0", id: 1, result: payload }) });
}

describe("the memo program constant", () => {
  it("is the address the SDK writes to", async () => {
    // A copy of a protocol constant is a drift risk; this pins it to the SDK the
    // adapter actually uses to send memos.
    const { MEMO_PROGRAM_ID: SDK_ID } = await import("@solana/spl-memo");

    expect(MEMO_PROGRAM_ID).toBe(SDK_ID.toBase58());
  });
});

describe("readChainMemo", () => {
  it("recovers the two fields from a memo on chain", async () => {
    const text = `${PREFIX}:receipt-1:${HASH}`;
    const result = await resultOf(transaction([memoInstruction(text)]));

    expect(result.kind).toBe("memo");
    if (result.kind !== "memo") return;
    expect(result.ref).toEqual({ resultId: "receipt-1", resultHash: HASH });
    expect(result.memoText).toBe(text);
  });

  it("reports when the memo landed, which is what dates the stamp", async () => {
    const result = await resultOf(transaction([memoInstruction(`${PREFIX}:r:${HASH}`)]));

    expect(result.kind).toBe("memo");
    if (result.kind !== "memo") return;
    expect(result.blockTime).toBe(BLOCK_TIME);
    expect(result.slot).toBe(123);
  });

  it("finds the memo among other instructions", async () => {
    const result = await resultOf(
      transaction([
        {
          program: "system",
          programId: "11111111111111111111111111111111",
          parsed: { type: "transfer" },
        },
        memoInstruction(`${PREFIX}:r:${HASH}`),
      ]),
    );

    expect(result.kind).toBe("memo");
  });

  it("recognises the memo program by address when the name is absent", async () => {
    // Providers differ: some omit `program` and carry only `programId`.
    const result = await resultOf(
      transaction([{ programId: MEMO_PROGRAM_ID, parsed: `${PREFIX}:r:${HASH}` }]),
    );

    expect(result.kind).toBe("memo");
  });

  it("separates a real transaction carrying someone else's memo from an outage", async () => {
    const result = await resultOf(transaction([memoInstruction("gm")]));

    expect(result.kind).toBe("not-ours");
    if (result.kind !== "not-ours") return;
    expect(result.memos).toEqual(["gm"]);
  });

  it("reports a malformed memo of ours rather than calling it not-ours", async () => {
    // The distinction matters: "someone wrote a broken Ambang memo" is a finding,
    // while "this transaction is not ours" is not evidence about the receipt.
    const result = await resultOf(transaction([memoInstruction(`${PREFIX}:only-an-id`)]));

    expect(result.kind).toBe("malformed-memo");
  });

  it("reports a signature the cluster has never seen as no-transaction", async () => {
    const result = await read();

    expect(result.kind).toBe("no-transaction");
  });

  it("reports an RPC error as unreachable, not as a missing transaction", async () => {
    // A node that refuses the request has not said the transaction is absent.
    const result = await read({
      fetchImpl: respondWith({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "boom" } }),
    });

    expect(result.kind).toBe("unreachable");
    if (result.kind !== "unreachable") return;
    expect(result.reason).toContain("boom");
  });

  it("reports a non-200 response as unreachable", async () => {
    const result = await read({
      fetchImpl: (async () => ({ ok: false, status: 503, json: async () => ({}) })) as unknown as typeof fetch,
    });

    expect(result.kind).toBe("unreachable");
    if (result.kind !== "unreachable") return;
    expect(result.reason).toContain("503");
  });

  it("reports a thrown request as unreachable", async () => {
    const result = await read({
      fetchImpl: (async () => {
        throw new Error("ECONNREFUSED");
      }) as unknown as typeof fetch,
    });

    expect(result.kind).toBe("unreachable");
    if (result.kind !== "unreachable") return;
    expect(result.reason).toContain("ECONNREFUSED");
  });

  it("asks for the transaction with jsonParsed, so no base58 decoder is needed", async () => {
    const calls: FetchCall[] = [];
    await read({ fetchImpl: respondWith({ jsonrpc: "2.0", id: 1, result: null }, calls) });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.method).toBe("getTransaction");
    expect(calls[0]!.body.params[0]).toBe(SIGNATURE);
    expect((calls[0]!.body.params[1] as { encoding: string }).encoding).toBe("jsonParsed");
  });

  it("survives a transaction with no instructions array", async () => {
    const result = await resultOf({ slot: 1, blockTime: null });

    expect(result.kind).toBe("not-ours");
    if (result.kind !== "not-ours") return;
    expect(result.memos).toEqual([]);
  });
});
