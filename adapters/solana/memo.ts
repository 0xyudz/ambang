/**
 * Writes the on-chain receipt: one memo per simulation.
 *
 * The memo is `"<prefix>:<resultId>:<resultHash>"`, where `resultHash` is
 * `sha256:<64 hex>`. The **format** and the **parser** live in
 * `core/memo/memo-text.ts`, because the offline verifier needs to read a memo and
 * cannot import an adapter. This file owns only what needs the Solana SDK: the
 * size limit, the round-trip check, and sending the transaction.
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

import { formatMemoText, parseMemoText } from "../../core/memo/memo-text.js";
import type { MemoRef } from "../../core/memo/memo-text.js";
import type { SolanaCommitment } from "../../core/types/config.js";

/** Solana's memo instruction data limit, in bytes. */
const MEMO_MAX_BYTES = 566;

/** Re-exported so a caller does not have to import `core/` directly. */
export type ReceiptRef = MemoRef;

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
 *
 * The byte limit is checked here rather than in `core/` because it is a property
 * of the Solana memo program, not of the format.
 */
export function buildMemoText(receipt: MemoRef, memoPrefix: string): string {
  const text = formatMemoText(receipt, memoPrefix);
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
