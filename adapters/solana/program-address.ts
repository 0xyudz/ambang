/**
 * The one PDA derivation the registry contract uses, backed by the Solana SDK.
 *
 * ## Why this is an adapter
 *
 * A program-derived address needs `sha256` over a concatenation of seeds and then an
 * ed25519 on-curve test with an incrementing bump — real curve arithmetic. `core/` may not
 * import `@solana/web3.js` (`scripts/lib/arch-rules.mjs` forbids every SDK), so the
 * derivation lives here and `classify` receives it as an injected function.
 *
 * That split is not ceremony. The same classifier runs in the browser, in the offline
 * verifier and in a unit test; a `core/` that reached for the SDK would run in exactly one
 * of those. Injecting the deriver is what keeps the contract pure and what lets
 * `program-binding.ts` be tested with a fake that can be made to disagree.
 *
 * ## Why `null` rather than a throw
 *
 * `classify` is total. A program id that is not a valid base58 public key is a value the
 * contract must survive, and the rule that needed the derivation refuses it by name (R44)
 * instead of the process crashing. Callers therefore get `null`, never an exception.
 *
 * ## The bundle cost, measured
 *
 * `@solana/web3.js` is not otherwise imported anywhere in the browser bundle, and pulling
 * it in for one function is not free. Measured on this repository's build:
 *
 *     without this import   636.96 kB raw / 189.10 kB gzip
 *     with this import      835.20 kB raw / 251.71 kB gzip
 *
 * so the derivation costs **+198 kB raw / +63 kB gzip**. That is a real trade and it was
 * made deliberately: R42 is the only check that binds a program artifact to the program
 * it names, and skipping it to save 63 kB would leave S1 open. If the bundle size ever
 * becomes the binding constraint, the correct response is a narrow ed25519 + sha256
 * derivation rather than dropping the check — the derivation is `sha256(seeds || bump ||
 * programId || "ProgramDerivedAddress")` with an on-curve test, which is a few hundred
 * lines, not a web3.js-sized surface.
 */
import { PublicKey } from "@solana/web3.js";

import type { ProgramAddressDeriver } from "../../core/registry/program-binding.js";

/**
 * `findProgramAddressSync([programId], loaderProgramId)`, or `null`.
 *
 * The seed is the **program id's 32 bytes**, which is the upgradeable loader's documented
 * `ProgramData` derivation. Both arguments are registry inputs, so the result cannot be
 * influenced by the artifact being checked.
 */
export const deriveProgramAddress: ProgramAddressDeriver = (programId, loaderProgramId) => {
  try {
    const [address] = PublicKey.findProgramAddressSync(
      [new PublicKey(programId).toBuffer()],
      new PublicKey(loaderProgramId),
    );

    return address.toBase58();
  } catch {
    return null;
  }
};
