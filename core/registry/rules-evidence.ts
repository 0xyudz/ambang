/**
 * R08–R12: the evidence record that owns the bytes.
 *
 * ## Why the record, not the entry, is the unit of trust
 *
 * Phase 3.12 §4.1: **a record is a claim; only bytes are evidence.** The entry
 * names an evidence record; the evidence record names an artifact and carries the
 * digest. Everything that decides *how old* the observation is and *what kind* of
 * observation it is comes from this record, so there is no second field on the
 * entry that could disagree with it (C3, C4).
 *
 * ## Why supersession is checked twice, and why the walk runs first
 *
 * R11 walks the chain from this record to a head, refusing a chain that never
 * terminates. R10 then refuses a record that is superseded at all — the question
 * "may I use this record", which the walk cannot answer.
 *
 * **R11 executes before R10, although the contract numbers them R10 then R11.** The
 * number is an identifier, not a position: R03 already executes after R12 for the
 * same reason (it needs a record R08 produces). The ordering here is not a matter of
 * taste — it is forced. A supersession cycle exists only if *every* record in it
 * points somewhere, so the starting record of any cycle has
 * `supersededBy !== null`. An R10-first order therefore refuses every cycle as
 * `superseded-evidence` and R11 can never run: the check Phase 3.12 §5.7 requires
 * would be dead code.
 *
 * Phase 3.12 §5.7's prose is also internally inconsistent on this point. It says the
 * self-cycle and two-record cycle are "caught by R10 before the walk" and that a
 * three-record cycle "is caught **only** by R11" — but the reference implementation's
 * own §9 measurement records all three as `unresolved/R10`, which is what an
 * R10-first order produces. The prose describes the intent (a cycle is R11's finding)
 * and the code implements the opposite. Running the walk first is the smallest
 * correction that makes the code match the stated intent, and it is a strictly better
 * diagnostic: §5.7 itself says a reader who sees `supersession-cycle` should treat the
 * registry as corrupt, and a corrupt registry is not remedied by "use the newer
 * record" — there is no newer record to use.
 *
 * Both refusals still fire, and no input becomes authorized:
 *
 *   - a superseded record whose chain reaches a head → R11 passes, R10 refuses
 *   - a record in a self-, two- or three-record cycle → R11 refuses
 *   - a record whose chain names an absent record or a malformed link → R11 refuses
 *   - a record that is already a head → R11 passes, R10 passes (the ordinary case)
 */
import { supersessionHead } from "./supersession.js";
import { EVIDENCE_KINDS } from "../types/mechanism.js";
import { refusalOf } from "./rules.js";
import { chain, isRecord, passed, stopped } from "./guards.js";import type { Stage } from "./guards.js";
import type { EntryKeysContext, EvidenceContext } from "../types/registry.js";

/** R08: the evidence record the entry names exists. */
export function checkEvidenceExists(context: EntryKeysContext): Stage<EvidenceContext> {
  const evidence = context.registry.evidence[context.evidenceId];
  if (!isRecord(evidence)) return stopped(refusalOf("R08"));

  return passed({
    ...context,
    evidence,
    programEvidence: programEvidenceOf(context),
  });
}

/**
 * The program-deployment record, or `null` when the entry names none.
 *
 * `null` is not an error here. R33–R35 own the program evidence and R34 refuses a
 * classification that never recorded one; refusing at R08 would report a missing
 * program record as a missing pool record, sending a reader to the wrong file.
 */
function programEvidenceOf(context: EntryKeysContext): Readonly<Record<string, unknown>> | null {
  if (context.programEvidenceId === null) return null;
  const record = context.registry.evidence[context.programEvidenceId];

  return isRecord(record) ? record : null;
}

/**
 * R09/R11/R10/R12: the record is committed, its chain terminates, it is live, and it
 * is a kind this contract consumes.
 *
 * R11 and R10 are separate refusals on purpose. A reader who sees
 * `supersession-cycle` should treat the registry as corrupt; a reader who sees
 * `superseded-evidence` should use the newer record. Collapsing them sends one of
 * those two readers to the wrong remedy.
 *
 * The walk runs before the liveness check so that a cycle is reported as a cycle.
 * See the header for why that order is forced rather than chosen.
 */
function checkRecordFields(context: EvidenceContext): Stage<EvidenceContext> {
  if (context.evidence.verificationStatus !== "verified-in-repo") {
    return stopped(refusalOf("R09"));
  }

  const walk = supersessionHead(context.registry.evidence, context.evidenceId);
  if (!walk.ok) return stopped(refusalOf("R11", walk.why));
  if (context.evidence.supersededBy !== null) return stopped(refusalOf("R10"));
  if (!isEvidenceKind(context.evidence.kind)) return stopped(refusalOf("R12"));

  return passed(context);
}

/**
 * Phase 2a — R08 through R12.
 *
 * The record that owns the bytes: does it exist, is it committed, is it live, does
 * its chain terminate, and is it a kind this contract consumes.
 */
export function checkEvidenceRecord(context: EntryKeysContext): Stage<EvidenceContext> {
  return chain(checkEvidenceExists(context), checkRecordFields);
}

function isEvidenceKind(value: unknown): boolean {
  return typeof value === "string" && (EVIDENCE_KINDS as readonly string[]).includes(value);
}
