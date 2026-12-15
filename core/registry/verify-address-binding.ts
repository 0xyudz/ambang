/**
 * The pool-address ↔ payload binding, for the two programs where one measurably exists.
 *
 * ## What this check adds, and what it does not
 *
 * `verify-payload.ts` establishes that a payload is a **well-formed instance** of a declared
 * account type on a program whose deployment is pinned. That is a real property and it was a
 * real repair — but it is satisfied by *any* 1544-byte `PoolState` on Raydium, including one
 * copied from a different pool. Length, discriminator and owner are public and copyable, so
 * an attacker can file pool A's bytes under pool B's address and every existing check agrees.
 *
 * This check closes that for the programs where the chain itself binds the two:
 *
 *     poolAddress === PDA([seedPrefix, ammConfig, tokenMint0, tokenMint1], ownerProgram)
 *
 * The seeds are read from the payload under verification; the program id is the account's
 * declared owner. A payload whose embedded seeds do not reproduce the address it is filed
 * under is not this pool's account, whatever else it looks like.
 *
 * ## Why only two of four programs
 *
 * Phase 10.9.7 measured this rather than assuming it, against the ten committed captures:
 *
 *   - **Raydium CLMM** and **PancakeSwap v3**: `["pool", amm_config@9, mint0@73, mint1@105]`
 *     reproduces all three captured addresses exactly. Confirmed.
 *   - **Orca Whirlpool**: the seeds decode to the expected values (`whirlpools_config` at 8,
 *     `token_mint_a` at 101, `token_mint_b` at 181) but `["whirlpool", config, mintA, mintB]`
 *     and every permutation, subset and 4-seed variant tried does not reproduce the address.
 *   - **Meteora DLMM**: `["lb_pair", x@88, y@120, bin_step]` across every plausible `bin_step`
 *     and the two-seed form does not reproduce the address either.
 *
 * For those two the binding is **absent from this contract**, and this module says so instead
 * of inventing a derivation that happens to fit. A made-up seed template that produced the
 * right address for one captured pool would be a coincidence dressed as a proof, and it would
 * refuse every honest future capture. So Orca and Meteora report `unknown` — which blocks the
 * verdict — and the limitation is named in the report rather than hidden.
 *
 * ## Why a blocked verdict, and not a pass
 *
 * `unknown` means "this question could not be answered". Reporting `pass` for a program with
 * no binding would claim a check nobody performed, and it is exactly the over-claim this
 * phase exists to remove. Blocking is uncomfortable and correct: the honest statement is that
 * for Orca and Meteora, address↔payload substitution is **not detectable offline**.
 */
import { decodeBase64 } from "./account-bytes.js";
import { check, valueOf } from "./verify-vocabulary.js";
import { isNonEmptyString } from "./guards.js";
import type { Check, Expectations } from "./verify-vocabulary.js";

/** The id this check reports under. Stable, so two runs are diffable. */
export const ADDRESS_BINDING_ID = "address-payload-binding";

/**
 * The derivation one program uses, as data rather than as code branches.
 *
 * `seedPrefix` is the literal the program hashes, `seeds` are the byte offsets of the three
 * 32-byte public keys inside the account payload. Offsets are part of the measurement: they
 * are where the captured payloads actually hold those values, and a layout change must
 * change this table rather than silently reading the wrong window.
 */
type Derivation = {
  readonly seedPrefix: string;
  readonly ammConfigOffset: number;
  readonly mint0Offset: number;
  readonly mint1Offset: number;
  /** The account length this derivation's offsets are valid for. */
  readonly space: number;
};

/**
 * The measured derivations, keyed by the program that owns the pool account.
 *
 * A program absent from this table has no binding this contract can check, and the check
 * reports that as `unknown` with the program named — never as a pass.
 */
const DERIVATIONS: Readonly<Record<string, Derivation>> = {
  // Raydium CLMM. Measured against `3ucNos4…` (SOL/USDC) and `FjuBy7…` (SPCX/USDC).
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: {
    seedPrefix: "pool",
    ammConfigOffset: 9,
    mint0Offset: 73,
    mint1Offset: 105,
    space: 1544,
  },
  // PancakeSwap v3, same account layout. Measured against `4sC7TF…` (USDT/USDC).
  HpNfyc2Saw7RKkQd8nEL4khUcuPhQ7WwY1B2qjx8jxFq: {
    seedPrefix: "pool",
    ammConfigOffset: 9,
    mint0Offset: 73,
    mint1Offset: 105,
    space: 1544,
  },
};

/** A program whose pool address this contract can re-derive. */
export type BoundProgram = { readonly programId: string; readonly seedPrefix: string };

/** The programs this contract can bind, for a caller that wants to state the limitation. */
export const BOUND_PROGRAMS: readonly BoundProgram[] = Object.entries(DERIVATIONS).map(
  ([programId, derivation]) => ({ programId, seedPrefix: derivation.seedPrefix }),
);

/**
 * Re-derives the pool address from the payload's own seeds, or `null` when it cannot.
 *
 * The deriver is injected for the same reason R42's is: a PDA needs ed25519 curve arithmetic
 * and `core/` may not import an SDK. It takes `(seeds, programId)` rather than the
 * `(programId, loaderProgramId)` pair `ProgramAddressDeriver` uses, because a pool PDA is
 * seeded from account bytes and not from a program id — a different derivation with a
 * different signature, and conflating the two would be a type that lies about its arguments.
 */
export type PoolAddressDeriver = (
  seeds: readonly Uint8Array[],
  programId: string,
) => string | null;

export type AddressBindingInput = {
  readonly artifact: unknown;
  readonly expectations: Expectations;
  readonly derivePoolAddress: unknown;
};

/**
 * Whether the payload under this address re-derives to this address.
 *
 * Five outcomes, and each is a distinct finding:
 *
 *   - `not-applicable` — a program-deployment artifact, which has no pool address at all
 *   - `unknown` — no binding exists for this program (Orca, Meteora) or no deriver was wired
 *   - `fail` — the payload is unreadable, or its seeds derive a different address
 *   - `pass` — the seeds derive exactly the address the artifact was requested against
 */
export function addressBindingCheck(input: AddressBindingInput): Check {
  if (input.expectations.kind === "program-deployment") return notApplicable();

  const owner = input.expectations.expectedOwner;
  if (!isNonEmptyString(owner)) return unknownOwner();

  const derivation = DERIVATIONS[owner];
  if (derivation === undefined) return unboundProgram(owner);
  if (typeof input.derivePoolAddress !== "function") return noDeriver();

  return derivedCheck(input, derivation, owner);
}

/** A programdata account is bound by `program-identity`, not by a pool-address derivation. */
function notApplicable(): Check {
  return check(
    ADDRESS_BINDING_ID,
    "not-applicable",
    "a programdata account is bound by program-identity, not by a pool-address derivation",
  );
}

/** Without a declared owner there is no program whose seeds could apply. */
function unknownOwner(): Check {
  return check(ADDRESS_BINDING_ID, "unknown", "no owner is declared for this account, so no derivation applies");
}

/**
 * The measured limitation: this contract has no derivation for this program.
 *
 * `unknown`, never `pass`. A pass would claim a check nobody performed, which is exactly the
 * over-claim this phase exists to remove.
 */
function unboundProgram(owner: string): Check {
  return check(
    ADDRESS_BINDING_ID,
    "unknown",
    `no pool-address derivation is established for program ${owner}, so payload substitution ` +
      "by this address cannot be detected offline",
  );
}

/** A derivation exists but the caller wired no deriver, so nothing was checked. */
function noDeriver(): Check {
  return check(
    ADDRESS_BINDING_ID,
    "unknown",
    "no pool-address deriver was supplied, so the address/payload binding was not checked",
  );
}

/** The comparison itself: the payload's own seeds, against the address it is filed under. */
function derivedCheck(input: AddressBindingInput, derivation: Derivation, owner: string): Check {
  const seeds = seedsOf(input.artifact, derivation);
  if (seeds === null) {
    return check(ADDRESS_BINDING_ID, "fail", "payload is too short or not decodable to carry the derivation seeds");
  }

  const derived = deriveSafely(input.derivePoolAddress as PoolAddressDeriver, seeds, owner);
  if (derived === null) {
    return check(ADDRESS_BINDING_ID, "fail", `the pool-address derivation for ${owner} failed`);
  }

  return derived === input.expectations.address
    ? check(
        ADDRESS_BINDING_ID,
        "pass",
        `the payload's own seeds derive the address it is filed under, under program ${owner}`,
      )
    : check(
        ADDRESS_BINDING_ID,
        "fail",
        `the payload's seeds derive ${derived}, not the address it is filed under (${input.expectations.address})`,
      );
}

/**
 * The three seeds the derivation consumes, or `null` when the payload cannot supply them.
 *
 * The length is checked against the derivation's own `space` before any offset is read, so a
 * short payload is a named failure rather than a `slice` that quietly returns fewer than 32
 * bytes and a derivation over the wrong input.
 */
function seedsOf(artifact: unknown, derivation: Derivation): readonly Uint8Array[] | null {
  const value = valueOf(artifact);
  if (value === null || typeof value.data !== "string") return null;

  const bytes = decodeBase64(value.data);
  if (bytes === null || bytes.length !== derivation.space) return null;

  return [
    new TextEncoder().encode(derivation.seedPrefix),
    windowOf(bytes, derivation.ammConfigOffset),
    windowOf(bytes, derivation.mint0Offset),
    windowOf(bytes, derivation.mint1Offset),
  ];
}

/** Exactly 32 bytes at `offset`. The caller has already proved the payload is long enough. */
function windowOf(bytes: readonly number[], offset: number): Uint8Array {
  return Uint8Array.from(bytes.slice(offset, offset + 32));
}

/** A deriver that throws or returns a non-string has not derived anything. */
function deriveSafely(deriver: PoolAddressDeriver, seeds: readonly Uint8Array[], programId: string): string | null {
  try {
    const derived = deriver(seeds, programId);

    return isNonEmptyString(derived) ? derived : null;
  } catch {
    return null;
  }
}
