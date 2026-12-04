/**
 * The memo text: how a receipt is written to, and read back from, the chain.
 *
 * ## Why this lives in `core/` and not in the adapter
 *
 * Writing a memo needs `@solana/web3.js`; reading one needs an RPC connection.
 * But *parsing* one needs neither — it is string arithmetic. It lived in
 * `adapters/solana/memo.ts` until the verifier needed it, and the verifier cannot
 * import an adapter: `scripts/verify.mjs` is dependency-free by design, so it
 * cannot reach `@solana/*`.
 *
 * The alternative was a second copy of the parser inside `scripts/`. That copy
 * would be the one that drifts — the stamp writes with one rule and the verifier
 * reads with another, and the failure mode is a receipt that verifies offline and
 * appears unverifiable on chain, or worse, the reverse. One parser, used by the
 * writer, the reader and the verifier, is the only arrangement where those three
 * cannot disagree.
 *
 * ## The format
 *
 *     <prefix>:<resultId>:<resultHash>
 *
 * `resultHash` is `sha256:<64 lowercase hex>`. Colon-delimited and versioned by
 * the prefix, with the hash last so a reader can find it from the right.
 *
 * ## Why the hash is found from the right
 *
 * `resultHash` itself contains a colon, so `text.split(":").at(-1)` returns only
 * the hex and loses the tag. The parser searches for the **last** `":sha256:"`
 * marker instead, which also means a `resultId` is allowed to contain colons —
 * including the marker text itself — because the last occurrence is the one that
 * belongs to the hash.
 *
 * ## Why a bad memo returns `null` rather than throwing
 *
 * A transaction may carry a memo belonging to another application, and "not
 * ours" is an ordinary answer. A caller that wants to treat it as an error can;
 * one that is scanning a wallet's history cannot, and should not have to catch
 * exceptions to skip strangers' transactions.
 */

/** The tagged digest shape every `resultHash` has. */
export const MEMO_HASH_PATTERN = /^sha256:[0-9a-f]{64}$/;

/** The separator before the hash, searched from the right. */
const HASH_MARKER = ":sha256:";

/** The two fields a memo carries, and the two a reader recovers. */
export type MemoRef = {
  readonly resultId: string;
  readonly resultHash: string;
};

/**
 * `<prefix>:<resultId>:<resultHash>`.
 *
 * No validation: the caller decides what to do with an unparseable result, and a
 * formatter that silently repaired its input would make the round-trip check in
 * the adapter meaningless.
 */
export function formatMemoText(ref: MemoRef, prefix: string): string {
  return `${prefix}:${ref.resultId}:${ref.resultHash}`;
}

/**
 * Recovers `{ resultId, resultHash }`, or `null` when the text is not a memo
 * with this prefix.
 */
export function parseMemoText(text: string, prefix: string): MemoRef | null {
  const head = `${prefix}:`;
  if (!text.startsWith(head)) return null;

  const rest = text.slice(head.length);
  const marker = rest.lastIndexOf(HASH_MARKER);
  // `<= 0` rather than `< 0`: an empty resultId is not a memo we wrote, because
  // `formatMemoText` with an empty id would produce `prefix::sha256:...` and the
  // adapter refuses to send one.
  if (marker <= 0) return null;

  const resultId = rest.slice(0, marker);
  const resultHash = rest.slice(marker + 1);
  if (!MEMO_HASH_PATTERN.test(resultHash)) return null;

  return { resultId, resultHash };
}
