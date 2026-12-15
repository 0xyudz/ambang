/**
 * Reading `config/registry-expectations.json` into the two shapes a promotion compares to.
 *
 * ## Why this file exists at all
 *
 * The expectations file is the **independent declaration** a capture is checked against.
 * Its own `_comment` says it was measured separately and is deliberately not derived from
 * any capture, because a verifier that reads its expectations out of the artifact it is
 * checking proves only that the artifact agrees with itself.
 *
 * Keeping the read here, in `core/`, means the promotion script and any future caller
 * parse that file the same way. A second parser is a second answer to "what does this
 * expectation say", and the day the two disagree the registry is built from one of them.
 *
 * ## Why a malformed entry is `null` rather than a throw
 *
 * The file is committed JSON and can be edited. An entry with a missing `owner` is not an
 * expectation, and a promotion that read it as one would compare an account to `undefined`
 * and report a mismatch that does not exist. `null` makes the caller say "no independent
 * expectation names this account", which is the true finding.
 */
import { isNonEmptyString, isRecord } from "./guards.js";

/** What the independent file declares about one pool account. */
export type AccountExpectation = {
  readonly label: string;
  readonly owner: string;
  readonly space: number;
  readonly discriminator: string;
};

/** What the independent file declares about one program's deployment. */
export type ProgramExpectation = {
  /** The key in the `programs` section. Never read from an artifact. */
  readonly programId: string;
  readonly label: string;
  readonly loaderProgramId: string;
  /** The pinned ProgramData address, used only to *select* the entry. */
  readonly programDataAddress: string;
  readonly programDataHash: string;
};

/** The account expectation for `address`, or `null` when nothing declares one. */
export function accountExpectationOf(expectations: unknown, address: unknown): AccountExpectation | null {
  const accounts = sectionOf(expectations, "accounts");
  if (accounts === null || !isNonEmptyString(address)) return null;

  const entry = accounts[address];
  if (!isRecord(entry)) return null;

  const { owner, space, discriminator } = entry;
  if (!isNonEmptyString(owner) || typeof space !== "number" || !isNonEmptyString(discriminator)) return null;

  return { label: labelOf(entry), owner, space, discriminator };
}

/**
 * The program expectation whose pinned address is `address`, or `null`.
 *
 * Resolved by the **pinned** address because a program-deployment record carries no
 * program id: its `request.address` is the derived ProgramData PDA. Keying the section by
 * program id is what makes the entry independent, and the address is only the selector.
 *
 * The address alone cannot be the whole check — a forger who rewrites `request.address` to
 * another configured program's PDA is *claiming* to be that program — which is why the
 * caller also compares the pinned digest. Selecting by address and verifying by digest is
 * the same pair R35 and R42 use online.
 */
export function programExpectationOf(expectations: unknown, address: unknown): ProgramExpectation | null {
  const programs = sectionOf(expectations, "programs");
  if (programs === null || !isNonEmptyString(address)) return null;

  for (const [programId, entry] of Object.entries(programs)) {
    const found = programEntryOf(programId, entry, address);
    if (found !== null) return found;
  }

  return null;
}

/** One `programs` entry, when it is the one that pins `address`. */
function programEntryOf(programId: string, entry: unknown, address: string): ProgramExpectation | null {
  if (!isRecord(entry)) return null;
  if (entry.programDataAddress !== address) return null;

  const { loaderProgramId, programDataHash } = entry;
  if (!isNonEmptyString(loaderProgramId) || !isNonEmptyString(programDataHash)) return null;

  return { programId, label: labelOf(entry), loaderProgramId, programDataAddress: address, programDataHash };
}

/** The human label, or `""`. A label is for a report and never for a comparison. */
function labelOf(entry: Readonly<Record<string, unknown>>): string {
  return isNonEmptyString(entry.label) ? entry.label : "";
}

/** One top-level section of the expectations file, or `null` when it is not a record. */
function sectionOf(value: unknown, key: string): Readonly<Record<string, unknown>> | null {
  if (!isRecord(value)) return null;
  const section = value[key];

  return isRecord(section) ? section : null;
}
