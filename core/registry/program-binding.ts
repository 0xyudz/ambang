/**
 * R42–R44: the deployment artifact is the programdata account of the program it names.
 *
 * ## The defect this closes
 *
 * Phase 10.9.1 measured that R35 compared `sha256(artifact.data)` to
 * `registry.programs[programId].programDataHash` — two committed files — and never asked
 * whether the artifact was the programdata account of `programId` at all. Filing Orca's
 * programdata under Raydium's program id, with Orca's hash recorded under Raydium, still
 * produced `verified-supported`. The artifact proved nothing about *which* program it
 * described, because the only address in it (`request.address`) was never compared to
 * anything the registry independently implied.
 *
 * ## Why derivation, and not the artifact's own claims
 *
 * The upgradeable loader's ProgramData account is a program-derived address:
 *
 *     ProgramData = PDA([programId], loaderProgramId)
 *
 * Both inputs come from the **registry**, not from the artifact. So the comparison
 *
 *     artifact.request.address  ===  PDA([entry.observedProgramId], program.loaderProgramId)
 *
 * cannot be satisfied by an artifact that merely repeats its own address. An artifact can
 * say any address it likes; only the one the registry's two declared inputs produce is
 * accepted. That is what makes this a binding rather than an assertion.
 *
 * ## Why the comparisons live in `program-identity.ts`
 *
 * Phase 10.9.3 found the same question answered twice: this rule asked it, and the
 * offline verifier asked a weaker version of it. Two implementations of one predicate is
 * how the online and offline paths drift. The predicates now live in
 * `program-identity.ts` and this module maps their answers onto rule ids, so the two
 * paths can disagree about *reporting* and not about *substance*.
 *
 * ## Why the deriver is injected rather than implemented here
 *
 * A PDA derivation needs ed25519 curve arithmetic, which lives in `@solana/web3.js`, and
 * `core/` is forbidden from importing any SDK (`scripts/lib/arch-rules.mjs`). Injecting the
 * deriver keeps `classify` pure, keeps the same classifier running in the browser, in the
 * offline verifier and in a test, and makes the derivation independently testable.
 *
 * The injection is also the fail-closed boundary: **no deriver is R44, not a pass.** A
 * caller that has not been wired for derivation cannot obtain an authorization, which is
 * the correct reading — it has not checked the thing this rule checks.
 *
 * ## Why the loader is a registry field
 *
 * R43 compares the account's owner to `program.loaderProgramId`. Declaring it makes two
 * things true at once: the derivation seed is a registry input, so a wrong loader yields a
 * wrong PDA and fails R42; and a program deployed by a different loader is *representable*
 * rather than silently assumed to be the upgradeable one. The `ProgramData` enum-tag check
 * is applied only when the declared loader is the upgradeable loader, because that tag is
 * that loader's account layout and not a universal one.
 *
 * ## What this still does not establish
 *
 * That the bytes are what the chain holds today. This binds *which account* the artifact
 * describes; it does not re-observe the chain. That is S2, and it needs a live read this
 * pure function cannot perform (see `docs/PHASE_10_9_2_LIVE_DEPLOYMENT_ADR.md`).
 */
import { isNonEmptyString, passed, stopped } from "./guards.js";
import {
  UPGRADEABLE_LOADER,
  deriveProgramDataAddress,
  isProgramDataAccount,
  ownerOf,
  requestAddressOf,
} from "./program-identity.js";
import { refusalOf } from "./rules.js";
import type { Stage } from "./guards.js";
import type { DeploymentContext } from "../types/registry.js";

export { UPGRADEABLE_LOADER } from "./program-identity.js";
export type { ProgramAddressDeriver } from "./program-identity.js";

/**
 * R42/R43/R44: the artifact describes the programdata account the registry implies.
 *
 * Three distinct failures, three distinct rules, because they need different remedies:
 * R44 means the caller was never wired for derivation, R42 means the address is wrong
 * (wrong program, wrong loader, or a substituted artifact), and R43 means the account at
 * that address is not a programdata account of the declared loader.
 *
 * The order is by what a reader can act on. A loader that was never recorded is refused
 * before any derivation is attempted, because there is no derivation to attempt; and an
 * address that is not the derived one is refused before its owner is read, because the
 * owner of the wrong account says nothing about this program.
 */
export function checkProgramBinding(context: DeploymentContext): Stage<DeploymentContext> {
  const loader = context.program.loaderProgramId;
  if (!isNonEmptyString(loader)) return stopped(refusalOf("R42", "loader-unrecorded"));

  const derived = deriveProgramDataAddress(context.deriveProgramAddress, context.observedProgramId, loader);
  if (derived === null) return stopped(refusalOf("R44"));

  if (requestAddressOf(context.deployment) !== derived) return stopped(refusalOf("R42", "address"));
  if (ownerOf(context.deployment) !== loader) return stopped(refusalOf("R43", "owner"));
  if (loader === UPGRADEABLE_LOADER && !isProgramDataAccount(context.deployment)) {
    return stopped(refusalOf("R43", "state"));
  }

  return passed(context);
}
