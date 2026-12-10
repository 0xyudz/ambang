/**
 * The one check that compares an artifact to **itself**.
 *
 * ## Why this is not `account-size`
 *
 * Every other check compares the artifact to something outside it: a digest, an
 * expected address, a declared layout. This one compares two claims inside the same
 * file — the node's `space` field against the length of the payload it sent. They are
 * two statements of one fact, and a file where they disagree is corrupt regardless of
 * what any registry says.
 *
 * ## The forgery that motivated it
 *
 * A negative control over real captured evidence found a gap. Relabelling `space` from
 * 1544 to 653 while leaving the bytes untouched passed every other check:
 *
 *   byte-integrity   passed, once the digest was recomputed over the forgery
 *   account-size     passed, because the payload really is 1544 and the layout says 1544
 *   data-decode      passed, because the bytes are unchanged
 *
 * The file was self-consistent and still lied about what the node reported. That is
 * exactly the class of defect a verifier exists to catch, and it needed its own check
 * rather than a tweak to `account-size` — the two questions are different, and merging
 * them would hide which one failed.
 *
 * ## Why a program-deployment is not applicable
 *
 * Programdata is never decoded: R35 hashes its base64 text. There is no decoded length
 * to compare `space` against, so the question does not arise. Reporting `unknown` would
 * block every valid deployment capture over a comparison the contract never makes.
 */
import { check, decodedOf, valueOf } from "./verify-vocabulary.js";
import type { Check, Expectations } from "./verify-vocabulary.js";

/** The id this check reports under. Stable, so two runs are diffable. */
export const SPACE_CONSISTENCY_ID = "space-consistency";

/**
 * Fails when the artifact's `space` field disagrees with its own payload length.
 *
 * `unknown` rather than `pass` when the comparison cannot be made, because a check
 * nobody could perform must not be reported as one that succeeded.
 */
export function spaceConsistencyCheck(artifact: unknown, expectations: Expectations): Check {
  if (expectations.kind === "program-deployment") {
    return check(SPACE_CONSISTENCY_ID, "not-applicable", "programdata length is not measured by decoding");
  }

  const space = valueOf(artifact)?.space;
  if (typeof space !== "number" || !Number.isInteger(space)) {
    return check(SPACE_CONSISTENCY_ID, "unknown", "the account carries no integer space field");
  }

  const bytes = decodedOf(artifact);
  if (bytes === null) return check(SPACE_CONSISTENCY_ID, "unknown", "account data is not decodable");
  if (bytes.length !== space) {
    return check(
      SPACE_CONSISTENCY_ID,
      "fail",
      `space says ${space} but the payload decodes to ${bytes.length} bytes`,
    );
  }

  return check(SPACE_CONSISTENCY_ID, "pass", `space and decoded length agree at ${space}`);
}
