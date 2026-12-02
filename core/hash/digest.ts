/**
 * Hashing as an interface, not an implementation.
 *
 * `core/` may not import `node:crypto`, and it should not: the same
 * canonicalization has to run in the browser (where WebCrypto is available and
 * `node:crypto` is not) and in `scripts/verify.mjs` on a judge's machine. If the
 * hash function were baked in here, one of those environments would need a
 * different code path, and two code paths are two chances to disagree.
 *
 * So the hasher is a parameter. The canonical text is computed once, here, and
 * the algorithm is supplied by whoever has one.
 */
import { canonicalize } from "./canonicalize.js";

/**
 * Takes the canonical text, returns a tagged digest.
 *
 * The tag (`sha256:`) is part of the return value rather than the caller's
 * responsibility, so a hash can never be stored without saying which algorithm
 * produced it.
 */
export type Hasher = (input: string) => string;

/**
 * Canonicalizes `value` and hashes the result.
 *
 * The value is canonicalized *here* rather than by the caller, so there is no
 * way to hash an unserialized object. A caller who forgets would otherwise
 * hash `"[object Object]"` and get a stable-looking but meaningless digest.
 */
export function digestWith(hasher: Hasher, value: unknown): string {
  return hasher(canonicalize(value));
}
