/**
 * Writes and parses the on-chain receipt: one memo per simulation.
 *
 * The memo is `"<prefix>:<resultId>:<resultHash>"`, where `resultHash` is
 * `sha256:<64 hex>`. That shape is deliberately colon-delimited and versioned,
 * and the hash is last so a reader can find it from the right.
 *
 * ## The colon inside the hash
 *
 * `resultHash` itself contains a colon (`sha256:`), so a naive
 * `text.split(":").at(-1)` returns only the hex. The parser therefore searches
 * for the **last** `":sha256:"` marker and validates the whole tagged digest.
 * A `resultId` is allowed to contain colons, including the marker text, because
 * the last occurrence is the one that belongs to the hash.
 *
 * ## Why the adapter takes two fields, not a `Receipt`
 *
 * `Receipt` lives in `application/`, and `adapters/` may not import upward. The
 * memo only needs `resultId` and `resultHash`, so it takes that structural
 * slice. A full `Receipt` is assignable to it; the dependency arrow stays down.
 *
 * ## What is not here
 *
 * No params and no result. The snapshot and the params are committed in the
 * repository and referenced by the hash, and a memo that carried them would be
 * larger without being more checkable.
 */
import { createMemoInstruction } from "@solana/spl-memo";
import {
  Transaction,
  TransactionExpiredBlockheightExceededError,
  TransactionExpiredTimeoutError,
} from "@solana/web3.js";
import type { Connection, Keypair } from "@solana/web3.js";
import type { SolanaCommitment } from "../../core/types/config.js";

/** Solana's memo instruction data limit, in bytes. */
const MEMO_MAX_BYTES = 566;
const HASH_MARKER = ":sha256:";
const HASH_PATTERN = /^sha256:[0-9a-f]{64}$/;

/** The two fields a memo carries, and the two a reader recovers. */
export type ReceiptRef = {
  readonly resultId: string;
  readonly resultHash: string;
};

export type MemoStamp = {
  readonly signature: string;
  readonly memo: string;
  /** `null` when the transaction was sent but confirmation timed out. */
  readonly slot: number | null;
};

export type WriteMemoDeps = {
  readonly connection: Connection;
  readonly signer: Keypair;
  readonly memoText: string;
  readonly commitment: SolanaCommitment;
};

/**
 * Builds the memo text and refuses anything that cannot be read back.
 *
 * The round-trip check is not decoration: it catches an empty `resultId`, an
 * untagged or truncated hash, and a prefix that makes the format ambiguous,
 * before the transaction is sent. A memo that cannot be parsed is a permanent
 * on-chain dead end.
 */
export function buildMemoText(receipt: ReceiptRef, memoPrefix: string): string {
  const text = `${memoPrefix}:${receipt.resultId}:${receipt.resultHash}`;
  const bytes = new TextEncoder().encode(text).length;

  if (bytes > MEMO_MAX_BYTES) {
    throw new Error(
      `memo is ${bytes} bytes, over the ${MEMO_MAX_BYTES}-byte limit. Shorten the resultId.`,
    );
  }
  if (parseMemoText(text, memoPrefix) === null) {
    throw new Error(
      "memo does not round-trip: resultId must be non-empty and resultHash must be sha256:<64 lowercase hex>.",
    );
  }

  return text;
}

/**
 * Recovers `{ resultId, resultHash }` from a memo, or `null` when the text is
 * not an Ambang memo with this prefix.
 *
 * `null` rather than a throw: a transaction may carry a memo that belongs to
 * another application, and "not ours" is an ordinary answer, not an error.
 */
export function parseMemoText(text: string, memoPrefix: string): ReceiptRef | null {
  const prefix = `${memoPrefix}:`;
  if (!text.startsWith(prefix)) return null;

  const rest = text.slice(prefix.length);
  const marker = rest.lastIndexOf(HASH_MARKER);
  if (marker <= 0) return null;

  const resultId = rest.slice(0, marker);
  const resultHash = rest.slice(marker + 1);
  if (!HASH_PATTERN.test(resultHash)) return null;

  return { resultId, resultHash };
}

/**
 * Sends one memo transaction and returns its signature.
 *
 * A confirmation timeout is not reported as a failure. The transaction may
 * still land, and claiming it failed would be a lie about an unknown state. The
 * caller gets the signature and `slot: null`, and can check later.
 */
export async function writeMemo(deps: WriteMemoDeps): Promise<MemoStamp> {
  const { connection, signer, memoText, commitment } = deps;
  const transaction = new Transaction().add(createMemoInstruction(memoText, [signer.publicKey]));
  transaction.feePayer = signer.publicKey;

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash(commitment);
  transaction.recentBlockhash = blockhash;
  transaction.sign(signer);

  const signature = await connection.sendRawTransaction(transaction.serialize(), {
    preflightCommitment: commitment,
  });

  return confirmMemo(connection, {
    signature,
    blockhash,
    lastValidBlockHeight,
    memoText,
    commitment,
  });
}

type PendingMemo = {
  readonly signature: string;
  readonly blockhash: string;
  readonly lastValidBlockHeight: number;
  readonly memoText: string;
  readonly commitment: SolanaCommitment;
};

async function confirmMemo(connection: Connection, pending: PendingMemo): Promise<MemoStamp> {
  try {
    const confirmation = await connection.confirmTransaction(
      {
        signature: pending.signature,
        blockhash: pending.blockhash,
        lastValidBlockHeight: pending.lastValidBlockHeight,
      },
      pending.commitment,
    );

    if (confirmation.value.err) {
      throw new Error(
        `memo transaction ${pending.signature} failed: ${JSON.stringify(confirmation.value.err)}`,
      );
    }

    return {
      signature: pending.signature,
      memo: pending.memoText,
      slot: confirmation.context.slot,
    };
  } catch (error) {
    if (isConfirmationTimeout(error)) {
      return { signature: pending.signature, memo: pending.memoText, slot: null };
    }
    throw error;
  }
}

function isConfirmationTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  return (
    error instanceof TransactionExpiredBlockheightExceededError ||
    error instanceof TransactionExpiredTimeoutError ||
    /block height exceeded|timed out/i.test(error.message)
  );
}
