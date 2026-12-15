/**
 * R33–R35: the program's deployed bytes, and R41: does a model exist for it.
 *
 * ## Why the program data hash is a value that is read
 *
 * Phase 3.11 measured the defect precisely: the previous contract checked that
 * `programDataHash` was non-`null` and **no rule ever read its value**. So the
 * "upgrade detector" detected only a human remembering to null the field after an
 * upgrade — which is the same as not detecting an upgrade.
 *
 * R35 compares `sha256(artifact.response.result.value.data)` to
 * `registry.programs[programId].programDataHash`. The **whole** programdata payload
 * is hashed: no ELF offset, no decoder. That is coarser than hashing the executable
 * bytes at a known offset and it is better for this purpose — any change to the
 * account (an upgrade, a redeploy, a different loader) moves the digest.
 *
 * ## What R35 does not establish
 *
 * That the bytes the registry names are the bytes the artifact records. Not that the
 * artifact is a real chain observation — that is H1, and no hash can solve it
 * (Phase 3.12 §4.5). The claim is consistency, never authenticity.
 *
 * It also does not establish *which account* the bytes came from. R35 compares two
 * committed files, so an artifact describing one program's deployment can satisfy
 * another program's record as long as the hash agrees. Phase 10.9.1 demonstrated exactly
 * that by filing Orca's programdata under Raydium's program id. R42–R44 close it by
 * deriving the expected address from registry inputs; see `program-binding.ts`.
 *
 * ## Why R41 is where the three-state answer is decided
 *
 * Everything up to here established *what the pool is*. R41 asks whether the engine
 * can calculate it, and the answer picks the variant:
 *
 *   - `modelAvailable === false` → `verified-unsupported`, carrying no authorization
 *   - family outside `ENGINE_MODELS` → `unresolved/R41`, because a capability
 *     claiming availability for a family with no model is contradictory and must fail
 *     closed rather than authorize a run the engine cannot perform
 *   - otherwise → `verified-supported`
 *
 * ## The contradiction branch is a defensive invariant, and cannot be reached
 *
 * The `capability-contradicts-engine` branch above is **not reachable through
 * `classify`**, and that is a theorem rather than an oversight:
 *
 *   - R31 requires `snapshotType ∈ {clmm, cp}`
 *   - R32 requires `snapshotType === family`
 *   - therefore `family ∈ {clmm, cp}` = `ENGINE_MODELS` before R41 runs
 *   - therefore `!isEngineModel(family)` is always false when `decideOutcome` sees it
 *
 * The branch is kept because `decideOutcome` is an exported function with a
 * `ProgramContext` parameter, and a context can be constructed by a caller that never
 * ran R31/R32 — a future engine, a repair script, a test. In that situation the
 * function must fail closed rather than mint an authorization for a family the engine
 * has no model for. It is the same argument §7.2 makes for comparison 3 in
 * `authorizeRun`: a second line that is never exercised is still a line that must be
 * correct, and deleting it would leave the decision resting on a rule in a different
 * file.
 *
 * `R41` itself **is** reachable through `classify`: `modelAvailable === false` returns
 * `verified-unsupported` with `{ rule: "R41", reason: "model-not-implemented" }`. That
 * is the rule doing its job — an identified mechanism the engine cannot calculate.
 * Only this one branch of the function is unreachable, and
 * `rules-program.test.ts` proves both halves: that the branch is unreachable through
 * `classify`, and that it behaves correctly when reached directly.
 */
import { digestOrNull, isEngineModel, isRecord, passed, stopped } from "./guards.js";
import { chain } from "./guards.js";
import { checkProgramBinding } from "./program-binding.js";
import { readArtifact } from "./artifact-reader.js";
import { refusalOf } from "./rules.js";
import type { Stage } from "./guards.js";
import type { Classification } from "../types/classification.js";
import type { CapabilityContext, DeploymentContext, ProgramContext } from "../types/registry.js";

/** R33: the program record the entry names exists. */
export function checkProgramExists(context: CapabilityContext): Stage<ProgramContext> {
  const program = context.registry.programs[context.observedProgramId];
  if (!isRecord(program)) return stopped(refusalOf("R33"));

  return passed({ ...context, program });
}

/**
 * R34/R35: a program-deployment artifact is recorded, and its bytes match the
 * registry's `programDataHash`.
 *
 * Both failures are R34 when the artifact cannot be read or is not a
 * `getAccountInfo` response — the artifact is absent in the sense that matters —
 * and R35 when it is readable but disagrees with the recorded hash. The digest is
 * `null`-guarded, so a value `canonicalize` refuses is R35 rather than a throw.
 */
export function checkProgramDeployment(context: ProgramContext): Stage<DeploymentContext> {
  const read = readArtifact(context.artifacts, context.programEvidence?.artifactPath);
  if (!read.ok) return stopped(refusalOf("R34", read.why));

  const data = programDataOf(read.value);
  if (data === null) return stopped(refusalOf("R34", "malformed"));

  const observed = digestOrNull(context.hasher, data);
  if (observed === null || observed !== context.program.programDataHash) {
    return stopped(refusalOf("R35"));
  }

  return passed({ ...context, deployment: read.value, deriveProgramAddress: context.deriveProgramAddress });
}

/**
 * The programdata payload as a string, or `null` when the artifact is not one.
 *
 * `data` is the base64 account payload and it is hashed as the **string** the RPC
 * returned, so the digest is stable regardless of how a decoder might normalise it.
 * R35's claim is about the recorded bytes, and the recorded bytes are text.
 */
function programDataOf(artifact: Readonly<Record<string, unknown>>): string | null {
  const response = artifact.response;
  if (!isRecord(response)) return null;
  const result = response.result;
  if (!isRecord(result)) return null;
  const value = result.value;
  if (!isRecord(value)) return null;

  return typeof value.data === "string" ? value.data : null;
}

/**
 * R41: the three-state answer.
 *
 * A `verified-unsupported` variant has **no `authorization` field**, so a caller
 * cannot reach `buildIssuanceReceipt` by forgetting to check the state. That is H2's
 * closure, and it is a property of the type rather than of a convention.
 *
 * `family` is carried on the unsupported variant so a screen can say *which*
 * mechanism was identified — that is the finding, and it is the difference between
 * "we do not know what this is" and "we know exactly what this is and cannot
 * calculate it".
 */
export function decideOutcome(context: ProgramContext): Classification {
  const { family } = context.mechanism;

  if (!context.capability.modelAvailable) {
    return {
      state: "verified-unsupported",
      mechanismId: context.mechanism.mechanismId,
      family,
      refusal: refusalOf("R41"),
    };
  }
  // Unreachable from `classify` (R31 + R32 imply `family ∈ ENGINE_MODELS`), kept as a
  // defensive invariant: this function is exported and a `ProgramContext` can be built
  // without running the pipeline. See the header for the argument in full.
  if (!isEngineModel(family)) {
    return { state: "unresolved", refusal: refusalOf("R41", "capability-contradicts-engine") };
  }

  return {
    state: "verified-supported",
    authorization: {
      mechanismId: context.mechanism.mechanismId,
      family,
      registryVersion: context.registry.registryVersion,
      registryHash: context.registry.registryHash,
      classifiedAsOf: context.asOf,
    },
  };
}

/**
 * Phase 5 — R33, R34, R35, R42–R44, then R41.
 *
 * The deployed bytes are the last evidence checked, because they are the last
 * evidence that can refuse. R41 then picks the variant, and it is the only place a
 * `Classification` is constructed — so "only `verified-supported` carries an
 * authorization" is a property of one function rather than a convention across
 * several.
 *
 * R42–R44 run between R35 and R41 because R35 proves the bytes are the bytes the
 * registry recorded, and only then is it worth asking whether the account those bytes
 * came from is the programdata account of this program. A binding checked before the
 * digest would be a comparison against bytes an attacker had not yet been held to.
 */
export function checkProgram(context: CapabilityContext): Stage<Classification> {
  return chain(checkProgramExists(context), (program) =>
    chain(checkProgramDeployment(program), (deployed) =>
      chain(checkProgramBinding(deployed), (bound) => passed(decideOutcome(bound))),
    ),
  );
}
