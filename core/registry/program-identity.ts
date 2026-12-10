/**
 * The pure identity predicates that both the online rule and the offline verifier use.
 *
 * ## Why this module exists
 *
 * Phase 10.9.2 closed the substitution defect on the **online** path: R42–R44 compare
 * `artifact.request.address` to `PDA([programId], loaderProgramId)`, with both inputs
 * taken from the registry. The **offline** verifier kept the older shape, in which the
 * expected address and expected owner were read out of the record — which the capture
 * tool had itself written from the artifact. So an artifact could still authenticate
 * itself in `verify-evidence.mjs` while being refused by `classify`.
 *
 * That is a contract inconsistency, and the cheapest way to keep it closed is to give
 * both paths **one** implementation of the comparisons and let them differ only in how
 * they report. So the predicates live here, and:
 *
 *   - `program-binding.ts` maps them to R42/R43/R44 refusals (authorization path)
 *   - `verify-program.ts` maps them to `pass`/`fail`/`unknown` checks (verifier path)
 *
 * Neither path re-implements "is this address the derived one". If that predicate ever
 * changes, it changes for both, and the parity test in
 * `tests/unit/registry/program-identity.test.ts` fails if they drift apart.
 *
 * ## Why the deriver is injected
 *
 * A PDA needs ed25519 curve arithmetic, which lives in `@solana/web3.js`, and `core/`
 * may not import an SDK (`scripts/lib/arch-rules.mjs`). Injecting the deriver keeps this
 * module pure, keeps it runnable in the browser, and makes "no deriver was supplied" a
 * value this module can report rather than a crash a caller has to interpret.
 *
 * ## What this does not establish
 *
 * That the program id it is given is the *right* program. This module answers "is this
 * account the programdata account of the program id and loader I was told", not "is
 * that program id the venue I think it is". The caller's expectation is the trust
 * anchor, and each caller documents where its expectation comes from.
 */
import { decodeBase64 } from "./account-bytes.js";
import { isNonEmptyString, isRecord } from "./guards.js";

/** The upgradeable loader whose `ProgramData` accounts this contract can decode. */
export const UPGRADEABLE_LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";

/** `ProgramData`'s enum tag, little-endian `u32` at offset 0 of the account payload. */
const PROGRAM_DATA_TAG = 3;

/** Four bytes of tag, read from the first six decoded bytes of the payload. */
const TAG_BYTES = 4;

/** Eight base64 characters carry six bytes, which is the smallest prefix holding a tag. */
const TAG_PREFIX_CHARACTERS = 8;

/**
 * Derives a program-derived address, or `null` when it cannot.
 *
 * `null` rather than a throw, because this is called from `classify` and the contract is
 * total: a deriver that rejects its input is a refusal with a rule id, not a crash a
 * caller has to interpret.
 */
export type ProgramAddressDeriver = (programId: string, loaderProgramId: string) => string | null;

/**
 * The programdata address for a program id and loader, or `null` when none can be had.
 *
 * Three ways to get `null`, and all of them are the same finding — *this derivation did
 * not happen* — because a caller that cannot derive has not checked the thing R42 checks:
 *
 *   1. no deriver was supplied (a caller not wired for derivation)
 *   2. the deriver returned something that is not a non-empty string
 *   3. the deriver threw
 *
 * Reporting them as one value is deliberate. Telling them apart would invite a caller to
 * treat "it threw" as recoverable, and there is nothing to recover to: the address is
 * unknown either way.
 */
export function deriveProgramDataAddress(
  deriver: unknown,
  programId: string,
  loaderProgramId: string,
): string | null {
  if (typeof deriver !== "function") return null;

  try {
    const derived = (deriver as ProgramAddressDeriver)(programId, loaderProgramId);

    return isNonEmptyString(derived) ? derived : null;
  } catch {
    return null;
  }
}

/** `artifact.request.address`, or `null` when the artifact carries no usable one. */
export function requestAddressOf(artifact: unknown): string | null {
  const request = field(artifact, "request");
  if (request === null) return null;

  return isNonEmptyString(request.address) ? request.address : null;
}

/** `response.result.value.owner`, or `null` when the response is not that shape. */
export function ownerOf(artifact: unknown): string | null {
  const value = resultValueOf(artifact);
  if (value === null) return null;

  return isNonEmptyString(value.owner) ? value.owner : null;
}

/**
 * True when the payload's first four bytes are the `ProgramData` enum tag.
 *
 * Only the first eight base64 characters are decoded. The payloads here are 1.7–13.3 MB,
 * and the repository's decoder is a single regular expression that exceeds the stack on
 * multi-megabyte input (`evidence-artifact.ts`'s `MAX_MEASURABLE_CHARACTERS`). Reading a
 * fixed prefix is both sufficient for a tag and safe at any payload size.
 *
 * A payload whose prefix is not base64 is not a `ProgramData` account this code can read,
 * so it fails the tag rather than throwing.
 */
export function isProgramDataAccount(artifact: unknown): boolean {
  const value = resultValueOf(artifact);
  if (value === null || typeof value.data !== "string") return false;

  const bytes = decodeBase64(value.data.slice(0, TAG_PREFIX_CHARACTERS));
  if (bytes === null || bytes.length < TAG_BYTES) return false;

  return tagOf(bytes) === PROGRAM_DATA_TAG;
}

/** `record[key]` as a plain record, or `null` at any missing step. */
function field(value: unknown, key: string): Readonly<Record<string, unknown>> | null {
  if (!isRecord(value)) return null;
  const found = value[key];

  return isRecord(found) ? found : null;
}

/** `response.result.value`, or `null` when the artifact is not a `getAccountInfo` response. */
function resultValueOf(artifact: unknown): Readonly<Record<string, unknown>> | null {
  const response = field(artifact, "response");
  if (response === null) return null;
  const result = field(response, "result");
  if (result === null) return null;

  return field(result, "value");
}

/** The first four bytes as a little-endian `u32`, which is how the loader writes its tag. */
function tagOf(bytes: readonly number[]): number {
  return bytes
    .slice(0, TAG_BYTES)
    .reduce((total, byte, index) => total + byte * 256 ** index, 0);
}
