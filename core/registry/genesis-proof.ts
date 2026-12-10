/**
 * When a genesis hash counts as a cluster proof, and when it is only a string.
 *
 * ## Why this is its own module rather than a helper in `capture-record.ts`
 *
 * Two callers need the same answer and must not drift: the overwrite guard in
 * `wouldWeakenClusterProof` (does the incoming record still prove its cluster?) and
 * the capture script's pre-flight check (may this run write over a stored record at
 * all?). A second copy of this predicate is how the two would come to disagree, and
 * a guard that disagrees with itself is worse than no guard.
 *
 * ## The defect this closes
 *
 * Phase 10.4.1 measured that `isProof` accepted **any** non-empty string. An endpoint
 * answering `"1111…"` or `"nonsense"` therefore counted as a cluster proof, so a
 * `--force` recapture replaced a record whose genesis hash was measured with one whose
 * hash named no network — and the run reported success. The guard existed, ran, and
 * could not fire for the case it was written for.
 *
 * ## Two questions, deliberately separate
 *
 * A hash can be **well-formed** without being **trusted**, and the two failures need
 * different remedies. A malformed hash is a broken endpoint or a broken capture; a
 * well-formed hash naming no known network is a wrong endpoint or an unknown chain.
 * Collapsing them into one boolean would make a reader go looking for a network
 * problem when the real finding is a corrupt file.
 *
 *   `isGenesisHashShaped`  - is this text a base58 Solana hash at all?
 *   `isTrustedGenesisHash` - is it one of the hashes this repository has measured?
 *
 * Neither function decides *which* cluster a hash belongs to. That question is
 * `clusterOfGenesis` in `adapters/solana/rpc-target.ts`, and it must stay there: it
 * needs the trusted table, and `core/` may not import an adapter.
 *
 * ## Why the trusted table is not duplicated here
 *
 * `isTrustedGenesisHash` takes the trusted set as an argument. Hard-coding the three
 * hashes in `core/` would be a second copy of a fact that already has one home, and a
 * second copy is a value that can silently disagree with the first. It would also be
 * the exact mistake this repository forbids: inventing a trust anchor inside the layer
 * that is supposed to verify against one.
 */

/**
 * A base58 Solana hash: the alphabet, and 43 or 44 characters.
 *
 * ## Why 43 is allowed as well as 44
 *
 * A 32-byte value base58-encodes to 43 or 44 characters depending on its leading
 * byte. All three hashes in `GENESIS_HASHES` happen to encode to 44, so a check
 * pinned to 44 would pass today and reject a real hash tomorrow. The bound is on the
 * *decoded length*, expressed as the character range that length can produce.
 *
 * ## Why the repository's existing `{32,44}` pattern is not reused
 *
 * It is the right pattern for a **pool address** and the wrong one here: 32 characters
 * is a valid pool address and also accepts `11111111111111111111111111111111`, which
 * is precisely the value Phase 10.4.1 demonstrated defeating the guard. A genesis hash
 * is a 32-byte value, so its text is longer than an address's minimum. Reusing the
 * address pattern would have re-opened the defect this module exists to close.
 */
const BASE58_HASH = /^[1-9A-HJ-NP-Za-km-z]{43,44}$/;

/** The number of characters a base58 32-byte value can occupy. */
export const GENESIS_HASH_LENGTHS: readonly number[] = [43, 44];

/**
 * True when `value` is text shaped like a Solana genesis hash.
 *
 * This is a **syntax** check. It says nothing about whether the hash names a network,
 * and a `true` here must never be read as "verified": `1111…` fails it only because it
 * is 32 characters, and a well-formed hash for an unknown chain would pass it.
 */
export function isGenesisHashShaped(value: unknown): value is string {
  return typeof value === "string" && BASE58_HASH.test(value);
}

/**
 * True when `value` is a genesis hash this repository has **measured**.
 *
 * `trusted` is the caller's known-hash set, supplied rather than looked up so `core/`
 * stays free of the adapter that owns it. Membership is the only thing that turns a
 * well-formed string into a cluster proof: a syntactically perfect hash that appears
 * in no trusted set names no cluster this build can reason about.
 *
 * An empty trusted set therefore proves nothing, which is the correct behaviour — a
 * caller with no trusted hashes has no anchor, and must not be given one by default.
 *
 * ## Why this is a type predicate
 *
 * A `true` here already implies the value is a string, because membership is only
 * reached after `isGenesisHashShaped` has narrowed it. Declaring that lets a caller
 * use the answer to *keep* the hash rather than re-checking the shape it just proved —
 * a second check would be a second thing to keep in step with this one.
 */
export function isTrustedGenesisHash(value: unknown, trusted: Iterable<unknown>): value is string {
  if (!isGenesisHashShaped(value)) return false;

  for (const known of trusted) {
    if (known === value) return true;
  }

  return false;
}
