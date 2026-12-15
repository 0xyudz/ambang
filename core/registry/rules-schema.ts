/**
 * R51 (evidence schema and provenance) - the classifier's own gate on what a record can be.
 *
 * ## The gap this closes, measured rather than assumed
 *
 * `classify` applied R01-R50 over field *values* and read no schema tag at all. The
 * consequence was measured, not theorised: a gen-1 artifact - one captured before the
 * source-identity contract existed - reached `verified-supported` when no `approvedProviders`
 * policy was in force. The defence against legacy evidence was the promotion boundary and the
 * registry anchor, and neither is a runtime check. A deployment that promoted a legacy
 * registry, or an operator who supplied policies in memory, could authorise a run over
 * evidence that cannot prove which cluster or provider it came from.
 *
 * ## Why this rule reads `sourceIdentity` and not `artifact.schema`
 *
 * The obvious implementation - refuse `schema !== "evidence/v2"` - would be **decorative**.
 * Measured across the three capture generations in this repository:
 *
 *     data/capture/       schema=evidence/v1  sourceIdentity=NO   slot=undefined
 *     data/capture-gen2/  schema=evidence/v1  sourceIdentity=NO   slot=undefined
 *     data/capture-gen3/  schema=evidence/v1  sourceIdentity=yes  slot=480238583...
 *
 * The artifact tag is `evidence/v1` in all three. `ARTIFACT_SCHEMA` is written by
 * `buildArtifact` and validated nowhere, so a rule keyed on it would either refuse every
 * artifact in the repository or accept every one, depending on which literal was chosen. The
 * version that actually separates the generations lives on the **record**
 * (`evidence-capture/v2`), and `classify` never sees a record - it sees artifacts and a
 * registry. So this rule keys on the field the v2 contract added to the artifact:
 * `sourceIdentity`, plus the `slot` that a v2 capture always records.
 *
 * ## Why provenance is required even though R47 is optional
 *
 * R47 refuses an artifact with no `sourceIdentity` **only when the registry carries an
 * `approvedProviders` list**. That makes the provenance check conditional on a policy that
 * ships empty, so the default deployment accepted artifacts that cannot name their source.
 * R51 makes the provenance requirement unconditional, which is the claim the v2 contract
 * already makes: a v2 capture always records it. The two rules do not overlap - R47 asks
 * "is this endpoint on the approved list", R51 asks "does this artifact carry provenance at
 * all" - and R51 runs first so a missing identity is reported as the missing field it is
 * rather than as a provider that failed to match.
 *
 * ## What this establishes and what it does not
 *
 * It establishes that the artifact is a v2 artifact with a well-formed provenance block. It
 * establishes nothing about whether that provenance is *true*: `endpointHost` is a
 * declaration the capture wrote, and `genesisHash` is what the node answered at capture
 * time, which R50's runtime check does not re-measure for stored evidence. A valid R51 is
 * "this record is shaped like evidence this deployment may act on", never "this record is
 * authentic".
 */
import { refusalOf } from "./rules.js";
import { isRecord, passed, stopped } from "./guards.js";
import { canonicalSourceIdentityOf } from "./source-identity.js";
import type { Stage } from "./guards.js";
import type { LayoutContext } from "../types/registry.js";

/**
 * R51: the artifact carries a well-formed source identity and a recorded slot.
 *
 * Runs after R13-R15 (the digest is proven, so these fields are the registry's) and before
 * R46/R47 (which read the same artifact and would otherwise report a missing identity as a
 * provider mismatch or a missing commitment).
 *
 * ## Why the signature takes and returns `LayoutContext`
 *
 * It sits between `checkBytes` and `checkCommitmentPolicy`, and both of those speak
 * `LayoutContext` - R46 and R47 have the identical signature for the identical reason. A
 * narrower type here would be a lie about where the rule runs: it would type-check only if it
 * were called first, before R13-R15 had proven the digest, which is precisely the ordering
 * this rule must not have.
 */
export function checkEvidenceSchema(context: LayoutContext): Stage<LayoutContext> {
  if (!isRecord(context.artifact.sourceIdentity)) {
    return stopped(refusalOf("R51", "source-identity-absent"));
  }
  if (canonicalSourceIdentityOf(context.artifact.sourceIdentity) === null) {
    return stopped(refusalOf("R51", "source-identity-malformed"));
  }

  return slotOf(context.artifact) === null
    ? stopped(refusalOf("R51", "slot-absent"))
    : passed(context);
}

/**
 * The recorded `response.result.context.slot`, or `null` when it is not a slot.
 *
 * A slot is a non-negative integer. `0` is a real slot (the genesis slot) so the check is
 * `>= 0`, not `> 0`; a float, a string `"480238583"` or a negative number is a record that
 * did not measure one, and reporting that as a missing slot is more useful than coercing it.
 */
function slotOf(artifact: Readonly<Record<string, unknown>>): number | null {
  const response = artifact.response;
  if (!isRecord(response)) return null;
  const result = response.result;
  if (!isRecord(result)) return null;
  const context = result.context;
  if (!isRecord(context)) return null;

  const slot = context.slot;

  return typeof slot === "number" && Number.isInteger(slot) && slot >= 0 ? slot : null;
}

