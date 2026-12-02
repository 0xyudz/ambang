/**
 * The Node implementation of `Hasher`.
 *
 * Lives in `adapters/` because it imports `node:crypto`. That is the whole
 * reason this file exists separately from `core/hash/digest.ts`: the boundary
 * between "pure domain" and "touches the platform" is a file boundary, so it is
 * visible in the import graph rather than only in a comment.
 *
 * The digest is prefixed with the algorithm name. A bare hex string forces every
 * reader to guess which function produced it, and a guess that is wrong fails
 * silently — the comparison just never matches.
 */
import { createHash } from "node:crypto";

/**
 * Returns `"sha256:<hex>"` for the UTF-8 bytes of `input`.
 *
 * Encoding is explicit. Without `"utf8"` Node would still do the right thing
 * for strings, but stating it means a future change to the input type cannot
 * quietly reinterpret the bytes.
 */
export function sha256(input: string): string {
  const hex = createHash("sha256").update(input, "utf8").digest("hex");
  return `sha256:${hex}`;
}
