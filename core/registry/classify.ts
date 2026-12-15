/**
 * `classify`: all 48 rules, in contract order, as one total pure function.
 *
 * ## Why the pipeline is six phases rather than forty-eight nested calls
 *
 * Phase 3.12 §6.6 fixes the order: structural checks before byte checks, and
 * freshness before the bytes are trusted. Each phase below returns the previous
 * context plus the fields it validated, or a refusal. The context types make the
 * order unforgeable — a rule cannot read a field an earlier rule has not produced,
 * because the type it receives does not have it.
 *
 * The phases are split where the *kind* of evidence changes:
 *
 *   1. registry + entry     structure, the clock, and the entry's own fields
 *   2. evidence + freshness  which record owns the bytes, and is it still usable
 *   3. bytes + layout        does the artifact say what the registry recorded
 *   4. policy                C-9 commitment and P2-e provider, from the verified artifact
 *   5. mechanism + type      what the pool is, and can the engine calculate it
 *   6. program + outcome     the deployed bytes, then the three-state answer
 *
 * ## Why R03 is not literally third
 *
 * The contract numbers it R03 because it is about the clock, but it cannot run
 * before R08 has produced the evidence record whose timestamp it needs. Phase 3.12
 * §5.2 states the rule and the reference implementation places it after R12; the
 * placement is stated here rather than left for a reader to notice.
 *
 * ## Why nothing throws
 *
 * Phase 3.12 §6.7 and Phase 3.11 M7: every map access is guarded, every digest is
 * wrapped, and every value is checked before use. `registry = null`,
 * `mechanisms = []`, a missing `maxEvidenceAgeDays`, a directory in place of an
 * artifact, and a `Symbol` in a family field all produce a refusal value. A caller
 * that catches broadly would read a crash as "no answer" and continue; a refusal
 * cannot be mistaken for that.
 *
 * ## Why `asOf` is injected
 *
 * Issuance injects a trusted clock; replay injects `authorization.classifiedAsOf`
 * from the receipt, so a replay re-decides freshness against the instant that was
 * hashed rather than against today. This function reads no clock of its own, which
 * is why a boundary instant can be tested exactly.
 */
import { chain } from "./guards.js";
import { checkRegistryAndEntry } from "./rules-entry.js";
import { checkEvidenceRecord } from "./rules-evidence.js";
import { checkCommitmentPolicy } from "./rules-commitment.js";
import { checkProviderApproval } from "./rules-provider.js";
import { checkFreshness } from "./rules-freshness.js";
import { checkBytes } from "./rules-artifact.js";
import { checkEvidenceSchema } from "./rules-schema.js";
import { checkMechanismAndType } from "./rules-mechanism.js";
import { checkProgram } from "./rules-program.js";
import type { Classification, ClassifyInput } from "../types/classification.js";

/**
 * Classifies one pool at one instant.
 *
 * Returns `verified-supported` with an authorization, `verified-unsupported` with a
 * finding and no authorization, or `unresolved` with the rule that fired. Never
 * throws, for any input.
 */
export function classify(input: ClassifyInput): Classification {
  const outcome = chain(checkRegistryAndEntry(input), (entry) =>
    chain(checkEvidenceRecord(entry), (evidence) =>
      chain(checkFreshness(evidence), (fresh) =>
        chain(checkBytes(fresh), (bytes) =>
          // R51 runs before R46/R47: all three read the artifact, and a record that carries no
          // provenance should be reported as missing provenance rather than as a provider that
          // failed to match an allow-list or a commitment that was not recorded.
          chain(checkEvidenceSchema(bytes), (shaped) =>
            chain(checkCommitmentPolicy(shaped), (committed) =>
              chain(checkProviderApproval(committed), (sourced) =>
                chain(checkMechanismAndType(sourced), (typed) => checkProgram(typed)),
              ),
            ),
          ),
        ),
      ),
    ),
  );

  if (!outcome.ok) return { state: "unresolved", refusal: outcome.refusal };

  return outcome.context;
}
