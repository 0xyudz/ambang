/**
 * Rebuilding a receipt's hash payload, without any ability to mint a receipt.
 *
 * ## Why this is separate from `build-receipt.ts`
 *
 * These two functions were the tail of `build-receipt.ts`, beside
 * `buildIssuanceReceipt`. That placement made a real hole in the simulation
 * boundary: `replay-receipt.ts` value-imports `recomputeIssuedHash` and
 * `recomputeLegacyHash`, so *any* module that imported replay also pulled in the
 * module holding the issuer. A direct-import fence cannot see that — a probe
 * confirmed a browser file importing `replay-receipt` passed the boundary check
 * while transitively reaching `buildIssuanceReceipt`.
 *
 * Splitting them is the fix rather than a widening of the fence. Verification
 * genuinely needs to rebuild a hash; it never needs to issue. Those are different
 * capabilities, and until they lived in different modules the architecture could
 * not express the difference.
 *
 * ## What these are, and are not
 *
 * They hash a payload from fields a caller supplies, and they take no authorization or
 * config parameter — a legacy hash cannot cover either, and a v2 hash is rebuilt from
 * the authorization and the `configDigest` already inside the receipt being replayed.
 * So neither can be used to upgrade a receipt, and neither can produce one: they
 * return a `string`.
 *
 * `recomputeLegacyHash` and `recomputeIssuedHash` remain exported from
 * `build-receipt.ts` as re-exports, so existing callers and the pinned integration
 * test did not have to move.
 */
import { digestWith } from "../core/hash/digest.js";
import { issuedPayload, legacyPayload } from "../core/receipt/receipt-payload.js";
import type { Hasher } from "../core/hash/digest.js";
import type { Authorization } from "../core/types/authorization.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";

/**
 * Rebuilding a **legacy** receipt during verification.
 *
 * This is not issuance and cannot become it. The signature has no authorization
 * parameter, so there is no way to hand it a fresher classification, and it hashes
 * the frozen four-key payload, so it cannot emit a v2 hash even if one were passed
 * in through `fields`.
 *
 * It exists as a separate function so the hash payload has exactly one definition
 * per shape: the builder and the replay call the same `legacyPayload`.
 */
export function recomputeLegacyHash(input: {
  readonly fields: {
    readonly engineVersion: string;
    readonly snapshotHash: string;
    readonly params: SimParams;
    readonly result: SimulateOutput;
  };
  readonly hasher: Hasher;
}): string {
  return digestWith(input.hasher, legacyPayload(input.fields));
}

/**
 * Rebuilding an **issued** receipt during verification.
 *
 * The authorization and the config digest come from the receipt being replayed, never
 * from parameters, so replay cannot be upgraded to issuance by supplying a better
 * authorization — or re-labelled by supplying a different config. A receipt whose
 * authorization or config digest was edited does not reproduce its own hash.
 *
 * The absence of a config parameter is deliberate and load-bearing. If replay accepted
 * a config, a caller could replay an old receipt under today's config, get a matching
 * hash, and claim the receipt had been issued under it. Reading the digest from the
 * receipt is what makes that impossible rather than merely discouraged.
 */
export function recomputeIssuedHash(input: {
  readonly fields: {
    readonly engineVersion: string;
    readonly snapshotHash: string;
    readonly params: SimParams;
    readonly result: SimulateOutput;
    readonly authorization: Authorization;
    readonly configDigest: string;
  };
  readonly hasher: Hasher;
}): string {
  return digestWith(input.hasher, issuedPayload(input.fields));
}
