/**
 * The three helpers every per-module rule suite shares.
 *
 * ## Why a helper file rather than copies
 *
 * Each rule suite asserts the same two things — which rule fired, and what the
 * detail was — against the same coherent fixture. Copying `ruleOf` into eight files
 * would let one copy drift into asserting a different thing, and the drift would be
 * invisible because each file still passes.
 *
 * ## Why these are not in `fixture.ts`
 *
 * `fixture.ts` builds values; this file interprets results. Keeping them apart means
 * a suite that only needs a registry does not have to import a `classify` wrapper,
 * and `fixture.ts` stays usable by the `authorizeRun` suite without pulling in the
 * rule-reading helpers.
 */
import type { classify } from "../../../core/registry/classify.js";
import type { Fixture } from "./fixture.js";
import { PROGRAM, artifactsOf, evidenceOf, hashOf, poolAccountBytes, poolArtifact } from "./fixture.js";

export type Result = ReturnType<typeof classify>;

/**
 * The rule id of an unresolved classification, or the state name otherwise.
 *
 * Returning the state name for the other two variants is deliberate: a test that
 * expects `verified-supported` reads the same way as one that expects `R22`, so a
 * mutation test never has to branch on the state it hopes to see.
 */
export function ruleOf(result: Result): string {
  return result.state === "unresolved" ? result.refusal.rule : result.state;
}

/** The refusal detail of an unresolved classification, or `""` for the others. */
export function detailOf(result: Result): string {
  return result.state === "unresolved" ? result.refusal.reason : "";
}

/**
 * A pool artifact whose account payload is rebuilt at `space`/`discriminator`.
 *
 * R22 compares the decoded byte count and R23 compares the first eight bytes, so a
 * test for either has to build an account with the exact shape it means to describe.
 */
export function withAccount(
  space: number,
  discriminator: string,
  owner: string = PROGRAM,
): Record<string, unknown> {
  return poolArtifact({
    response: { result: { value: { owner, data: poolAccountBytes(space, discriminator) } } },
  });
}

/**
 * Installs `artifact` as the pool artifact and re-records its digest.
 *
 * Both halves are needed: changing the artifact alone would fail R15 (the bytes no
 * longer hash to the recorded digest), and a test that stopped there would report
 * `artifact-digest-mismatch` while claiming to test R16 or R19.
 */
export function usePoolArtifact(fixture: Fixture, artifact: Record<string, unknown>): void {
  artifactsOf(fixture)["ev-pool.json"] = artifact;
  evidenceOf(fixture).artifactDigest = hashOf(artifact);
}
