/**
 * Pool-address derivation, backed by the Solana SDK.
 *
 * ## Why this is separate from `program-address.ts`
 *
 * `deriveProgramAddress(programId, loaderProgramId)` derives a **programdata** address from a
 * program id. This derives a **pool** address from account payload bytes. The two take
 * different arguments and answer different questions, and the check that consumes this one
 * must not be able to be handed the other by mistake — so they are different functions with
 * different signatures rather than one function with a mode.
 *
 * ## Why the seeds are raw bytes
 *
 * A pool PDA is seeded from the account's own public keys, which are 32-byte values read out
 * of the payload. Passing them as base58 strings would require an encode in `core/` and a
 * decode here, and the two would have to agree about an encoding that adds nothing: the
 * derivation hashes bytes.
 *
 * ## Why `null` rather than a throw
 *
 * The caller is a verifier that must stay total. A seed set the runtime rejects (an empty
 * seed, a seed over 32 bytes) is a value the caller reports as a failed derivation, not a
 * crash a reader has to interpret.
 */
import { PublicKey } from "@solana/web3.js";

import type { PoolAddressDeriver } from "../../core/registry/verify-address-binding.js";

/**
 * Derives the pool address for a program, or `null` when the inputs cannot produce one.
 *
 * `findProgramAddressSync` returns the address and the bump it found. The bump is not
 * returned here because the contract does not record it: the address is the claim, and the
 * bump is an implementation detail of how it was reached.
 */
export const derivePoolAddress: PoolAddressDeriver = (seeds, programId) => {
  try {
    const [address] = PublicKey.findProgramAddressSync(
      seeds.map((seed) => Buffer.from(seed)),
      new PublicKey(programId),
    );

    return address.toBase58();
  } catch {
    return null;
  }
};
