/**
 * Reads an Ambang memo back from a signature.
 *
 * This is the public half of the stamp: anyone with an RPC URL and no key can
 * take a signature, fetch the transaction, and recover the `resultId` and
 * `resultHash` that were written. The app's "cek receipt" page uses this; the
 * offline verifier does not, because verification must work without a network.
 *
 * A transaction that is not an Ambang memo returns `null`. That includes a
 * missing transaction, a memo for another application, and a memo whose text
 * does not parse. None of those is an exception: they are ordinary "not ours".
 */
import { MEMO_PROGRAM_ID } from "@solana/spl-memo";
import bs58 from "bs58";
import type {
  Connection,
  ParsedInstruction,
  PartiallyDecodedInstruction,
} from "@solana/web3.js";

import type { SolanaCommitment } from "../../core/types/config.js";
import { parseMemoText } from "../../core/memo/memo-text.js";
import type { MemoRef } from "../../core/memo/memo-text.js";

export type ReadMemoOptions = {
  readonly memoPrefix: string;
  readonly commitment: SolanaCommitment;
};

export async function readMemo(
  connection: Connection,
  signature: string,
  options: ReadMemoOptions,
): Promise<MemoRef | null> {
  const transaction = await connection.getParsedTransaction(signature, {
    // `getParsedTransaction` stops at `confirmed`: the RPC has no historical
    // lookup at `processed`. Reading a `processed` config therefore reads at
    // `confirmed`, which is the earliest level a memo can be fetched back at.
    commitment: readCommitment(options.commitment),
    maxSupportedTransactionVersion: 0,
  });

  if (transaction === null) return null;

  for (const instruction of transaction.transaction.message.instructions) {
    if (!instruction.programId.equals(MEMO_PROGRAM_ID)) continue;

    const text = memoTextOf(instruction);
    if (text === null) continue;

    const ref = parseMemoText(text, options.memoPrefix);
    if (ref !== null) return ref;
  }

  return null;
}

function readCommitment(commitment: SolanaCommitment): "confirmed" | "finalized" {
  return commitment === "processed" ? "confirmed" : commitment;
}

/**
 * The RPC returns a memo either already parsed as a string or as raw base58
 * instruction data, depending on the cluster and the transaction version. Both
 * are handled, because a reader that works on one provider and not another is
 * not a reader a judge can rely on.
 */
function memoTextOf(instruction: ParsedInstruction | PartiallyDecodedInstruction): string | null {
  if ("parsed" in instruction && typeof instruction.parsed === "string") {
    return instruction.parsed;
  }
  if ("data" in instruction && typeof instruction.data === "string") {
    return decodeBase58(instruction.data);
  }
  return null;
}

function decodeBase58(data: string): string | null {
  try {
    return new TextDecoder().decode(bs58.decode(data));
  } catch {
    return null;
  }
}
