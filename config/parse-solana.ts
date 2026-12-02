/**
 * The Solana section of `config/config.json`.
 *
 * Split from `parse-sections.ts` because that file is already at the 150-line
 * ceiling, and the honest response to a size limit is a new module, not a raised
 * limit. The section is small but load-bearing: the prefix is the contract
 * between the writer and the reader of every on-chain receipt.
 */
import type { SolanaCommitment, SolanaConfig } from "../core/types/config.js";
import { ConfigError } from "./config-error.js";
import {
  requireExactKeys,
  requireNumber,
  requireRecord,
  requireString,
} from "./parse-primitives.js";

const COMMITMENTS: readonly SolanaCommitment[] = ["processed", "confirmed", "finalized"];

export function parseSolana(raw: unknown): SolanaConfig {
  const record = requireRecord(raw, "solana");
  requireExactKeys(record, ["memoPrefix", "commitment", "minBalanceSol"], "solana");

  const memoPrefix = requireString(record.memoPrefix, "solana.memoPrefix");
  if (/\s/.test(memoPrefix)) {
    throw new ConfigError("solana.memoPrefix must not contain whitespace");
  }
  if (memoPrefix.endsWith(":")) {
    throw new ConfigError("solana.memoPrefix must not end with a colon");
  }

  const commitment = requireString(record.commitment, "solana.commitment");
  if (!isCommitment(commitment)) {
    throw new ConfigError(
      `solana.commitment must be one of ${COMMITMENTS.join(", ")}, got ${JSON.stringify(commitment)}`,
    );
  }

  const minBalanceSol = requireNumber(record.minBalanceSol, "solana.minBalanceSol");
  if (minBalanceSol <= 0) {
    throw new ConfigError("solana.minBalanceSol must be positive");
  }

  return { memoPrefix, commitment, minBalanceSol };
}

function isCommitment(value: string): value is SolanaCommitment {
  return (COMMITMENTS as readonly string[]).includes(value);
}
