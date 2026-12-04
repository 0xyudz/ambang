/**
 * Reads an Ambang memo back from the chain, with no dependencies.
 *
 * ## Why this is `fetch` and not `@solana/web3.js`
 *
 * `scripts/verify.mjs` must run on a judge's machine with nothing installed but
 * Node. `adapters/solana/rpc.ts` does the same job through the Solana SDK, and
 * that is the right tool for the app — but importing it here would make the
 * verifier depend on a package tree the verifier exists to not depend on. One
 * JSON-RPC POST is the whole of what is needed.
 *
 * ## What this proves, and what it does not
 *
 * The memo carries `resultId` and `resultHash` and nothing else. So a matching
 * memo proves that **this hash** was published to the chain, and when. It does
 * not prove the hash is correct — that is what recomputing the result from the
 * committed snapshot does. The two checks answer different questions and the
 * verifier prints them separately:
 *
 *     recomputation  does the engine still produce this hash from this data?
 *     chain          did someone actually publish this hash, and when?
 *
 * Before this existed the memo was decorative: it was written but never read
 * back by anything that could fail, so "stamped on mainnet" was a claim about a
 * transaction rather than evidence about a receipt.
 *
 * ## Why every outcome is a value rather than an exception
 *
 * The interesting failures are all ordinary: the RPC is down, the signature is
 * not a transaction, the transaction carries someone else's memo. Throwing would
 * collapse them into one message and make "cannot decide" indistinguishable from
 * "decided and disagreed" — which is the distinction the exit code must keep.
 */

/**
 * The SPL Memo program's address.
 *
 * A protocol constant, not a tunable: every `spl-memo` instruction is sent to
 * this program, on every cluster, and it does not change per config.
 * `tests/unit/scripts/memo-reader.test.ts` pins it against `@solana/spl-memo`'s
 * `MEMO_PROGRAM_ID`, so this copy cannot drift from the SDK the writer uses.
 */
export const MEMO_PROGRAM_ID = "Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH";

/** The `program` name a `jsonParsed` response uses for the memo program. */
const MEMO_PROGRAM_NAME = "spl-memo";

const DEFAULT_TIMEOUT_MS = 20_000;

/**
 * The memo an Ambang transaction carries, or the reason there is none.
 *
 * Five outcomes, and the caller has to handle each one differently:
 *
 *   - `memo`             the chain holds a well-formed Ambang memo
 *   - `malformed-memo`   it holds one with our prefix that does not parse
 *   - `not-ours`         the transaction is real but carries no Ambang memo
 *   - `no-transaction`   the RPC answered, and has never seen this signature
 *   - `unreachable`      the RPC could not be asked at all
 *
 * Only the first can produce a verdict. The last two mean **cannot decide**,
 * which is not the same as a mismatch and must not be reported as one.
 */
export async function readChainMemo(options) {
  const fetched = await fetchTransaction(options);

  if (fetched.kind !== "transaction") return fetched;

  const memos = memoTextsOf(fetched.transaction);
  const ours = memos.find((text) => text.startsWith(`${options.memoPrefix}:`));
  if (ours === undefined) return { kind: "not-ours", memos };

  // The same parser the writer uses, handed in rather than reimplemented: a
  // second copy of the format here is how the writer and the verifier would come
  // to disagree about what a valid memo is.
  const ref = options.parseMemoText(ours, options.memoPrefix);
  if (ref === null) return { kind: "malformed-memo", memoText: ours };

  return { kind: "memo", memoText: ours, ref, blockTime: fetched.blockTime, slot: fetched.slot };
}

/**
 * One JSON-RPC `getTransaction`, classified.
 *
 * `jsonParsed` rather than `json`: the parsed encoding hands the memo over as a
 * string, so a file meant to have no dependencies needs no base58 decoder.
 */
async function fetchTransaction(options) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  let payload;
  try {
    const response = await fetchImpl(options.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(requestBody(options.signature)),
      signal: controller.signal,
    });

    if (!response.ok) return unreachable(`RPC returned HTTP ${response.status}.`);
    payload = await response.json();
  } catch (error) {
    return unreachable(describeError(error));
  } finally {
    clearTimeout(timer);
  }

  if (payload?.error !== undefined && payload?.error !== null) {
    return unreachable(`RPC error ${payload.error.code}: ${payload.error.message}.`);
  }
  if (payload?.result === null || payload?.result === undefined) {
    return { kind: "no-transaction" };
  }

  return {
    kind: "transaction",
    transaction: payload.result,
    blockTime: readBlockTime(payload.result),
    slot: typeof payload.result.slot === "number" ? payload.result.slot : null,
  };
}

function requestBody(signature) {
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "getTransaction",
    params: [
      signature,
      {
        encoding: "jsonParsed",
        // `confirmed` rather than `finalized`: a receipt stamped minutes ago is
        // worth reading, and a memo is immutable once it is in a block.
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      },
    ],
  };
}

/** Every memo string the transaction carries, in instruction order. */
function memoTextsOf(transaction) {
  const instructions = transaction?.transaction?.message?.instructions;
  if (!Array.isArray(instructions)) return [];

  return instructions.map(memoTextOf).filter((text) => typeof text === "string");
}

/**
 * The memo text of one instruction, or `null` when it is not a memo.
 *
 * Two shapes are accepted because providers differ: `jsonParsed` sets
 * `program: "spl-memo"` and `parsed: "<text>"`, while some paths carry only the
 * raw `programId`. A reader that works on one provider and not another is not a
 * reader a judge can rely on.
 */
function memoTextOf(instruction) {
  if (instruction?.program !== MEMO_PROGRAM_NAME && instruction?.programId !== MEMO_PROGRAM_ID) {
    return null;
  }

  return typeof instruction.parsed === "string" ? instruction.parsed : null;
}

function readBlockTime(transaction) {
  return typeof transaction.blockTime === "number" ? transaction.blockTime : null;
}

function unreachable(reason) {
  return { kind: "unreachable", reason };
}

function describeError(error) {
  if (error instanceof Error && error.name === "AbortError") {
    return "RPC request timed out.";
  }
  return `RPC request failed: ${error instanceof Error ? error.message : String(error)}.`;
}
