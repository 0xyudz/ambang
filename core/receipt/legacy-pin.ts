/**
 * P3 — the full-receipt pin for a historical (legacy) receipt.
 *
 * ## What a pin is, exactly
 *
 * Phase 3.10 §2.2 defines it: `sha256` over the canonical receipt **minus**
 * `resultHash`. That leaves seven keys — `resultId`, `engineVersion`,
 * `snapshotHash`, `pool`, `date`, `params`, `createdAt` — and the digest covers
 * every one of them.
 *
 * ## Why `resultHash` is the one key left out
 *
 * Not an omission, and it is worth being precise because the whole rule depends on
 * it. The two halves cover the receipt between them and neither is redundant:
 *
 * - `resultHash` is checked by **recomputation**. A verifier re-runs the engine from
 *   the committed snapshot and rebuilds the hash, so an edited `resultHash` fails
 *   there.
 * - The pin covers **everything else**, including `resultId` and `createdAt`, which
 *   are the two fields `resultHash` deliberately excludes. Those two are what
 *   distinguish a replay from a fresh issuance, which is why a pin over `resultHash`
 *   alone could not do this job.
 *
 * So a receipt must satisfy both: its pin must be committed, and its `resultHash`
 * must recompute. Editing either one is caught by the control that covers it.
 *
 * ## Why this is a replay fence and not an issuance gate
 *
 * Stated here so a later reader does not over-claim it. If a caller re-runs with the
 * fixture's own `resultId` **and** `createdAt`, the canonical field values are identical
 * by construction and no pin can separate them (Phase 3.10 §2.2, measured). The pin
 * answers "was this receipt's content published before the v2 contract existed?" It
 * cannot answer "was this receipt minted by a path that required an authorization?".
 * That question is the type split's, and the two controls are not alternatives.
 *
 * ## What the pin does not prove
 *
 * Authorship. It is a digest over the receipt's canonical field values, so it proves
 * those values are the values that were committed to `legacy-pins.json`. It is **not** a
 * digest over the file's bytes: re-indenting or minifying a receipt leaves its pin
 * unchanged, because `canonicalize` re-serialises the parsed value before hashing. That
 * is the right behaviour for a pin - the thing being committed to is the receipt's
 * content, not one editor's whitespace - but it means "the exact bytes" would be a false
 * description of what P3 compares. Nothing here is signed, and U9 remains unimplemented
 * (Phase 3.12 §11.2). The pin set is protected by repository review, which is a social
 * control, not a cryptographic one.
 */
import { digestWith } from "../hash/digest.js";
import { readReceiptShape } from "./receipt-shape.js";
import type { Hasher } from "../hash/digest.js";

/** The only `schema` a pin file may carry. */
export const LEGACY_PIN_SCHEMA = "legacy-pins/v1";

/** The refusal reason P3 mandates, spelled once so both verifiers emit it. */
export const LEGACY_UNPINNED = "legacy-receipt-unpinned";

/** The keys a pin entry must carry, and no others. */
const PIN_ENTRY_KEYS: readonly string[] = ["pin", "resultId"];

/** The keys a pin file must carry, and no others. */
const PIN_FILE_KEYS: readonly string[] = ["schema", "pins"];

/** `sha256:` plus 64 lowercase hex characters. */
const PIN_PATTERN = /^sha256:[0-9a-f]{64}$/;

/** The receipt key the pin deliberately excludes. See the header. */
const EXCLUDED_KEY = "resultHash";

/**
 * The full-receipt pin of a legacy receipt, or `null` when it cannot be computed.
 *
 * `null` rather than a throw because the input is parsed JSON: a receipt carrying a
 * value `canonicalize` refuses is a receipt that cannot be pinned, which the caller
 * must report as `legacy-receipt-unpinned` rather than crash on.
 */
export function legacyPinOf(receipt: unknown, hasher: Hasher): string | null {
  if (!isRecord(receipt)) return null;

  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(receipt)) {
    if (key === EXCLUDED_KEY) continue;
    payload[key] = value;
  }

  try {
    return digestWith(hasher, payload);
  } catch {
    return null;
  }
}

/**
 * Every reason a pin file is unusable, by name.
 *
 * A list rather than a first-failure throw, so a reviewer reading a refusal sees the
 * whole of what is wrong with the file rather than the first line of it.
 */
export function describePinFileProblems(value: unknown): readonly string[] {
  if (!isRecord(value)) return ["pin-file-not-an-object"];
  if (!hasExactlyKeys(value, PIN_FILE_KEYS)) return ["pin-file-key-set"];
  if (value.schema !== LEGACY_PIN_SCHEMA) return ["pin-file-schema"];

  return entryProblems(value.pins);
}

/** Problems with the `pins` array itself, then with each entry. */
function entryProblems(pins: unknown): readonly string[] {
  if (!Array.isArray(pins)) return ["pins-not-an-array"];

  const problems: string[] = [];
  const seen = new Set<string>();

  for (const [index, entry] of pins.entries()) {
    problems.push(...oneEntryProblems(entry, index, seen));
  }

  return problems;
}

/** Problems with one entry, recording its pin so a duplicate can be named. */
function oneEntryProblems(entry: unknown, index: number, seen: Set<string>): readonly string[] {
  if (!isRecord(entry)) return [`pin[${index}]-not-an-object`];
  if (!hasExactlyKeys(entry, PIN_ENTRY_KEYS)) return [`pin[${index}]-key-set`];
  if (!isPin(entry.pin)) return [`pin[${index}]-malformed`];
  if (typeof entry.resultId !== "string" || entry.resultId.length === 0) {
    return [`pin[${index}]-resultId`];
  }

  if (seen.has(entry.pin)) return [`pin[${index}]-duplicate`];
  seen.add(entry.pin);

  return [];
}

/**
 * Whether `pin` appears in a pin file that has already been validated.
 *
 * Takes the validated file rather than `unknown` so the membership test is not
 * reachable on a malformed set: an unreadable pin file must refuse the receipt, not
 * quietly report it as unpinned for the wrong reason.
 */
export function isPinned(pinFile: unknown, pin: string): boolean {
  if (!isRecord(pinFile) || !Array.isArray(pinFile.pins)) return false;

  return pinFile.pins.some((entry) => isRecord(entry) && entry.pin === pin);
}

/**
 * P3, as one decision over a receipt and the committed pin set.
 *
 * ## Why this is a `core/` function and not a line in each verifier
 *
 * There are two verifiers — `application/verify-result.ts` and `scripts/verify.mjs` —
 * and Phase 3.11 measured what happens when two verifiers each decide a question for
 * themselves: they disagree, and the disagreement is invisible. So the rule is here,
 * once, and both call it.
 *
 * ## What it refuses, and why the shape is read first
 *
 * Only a **legacy** receipt is subject to the pin rule. A v2 receipt carries an
 * authorization and is checked by `readReceiptShape` and by recomputation; applying a
 * pin to it would be a second, weaker claim standing beside the real one. A malformed
 * receipt is left to the shape reader, which already names its problem more precisely
 * than "unpinned" could.
 *
 * The order matters for the downgrade attack. A receipt whose `schema` and
 * `authorization` were both deleted reads as `legacy` here - that is the structural
 * residual Phase 3.12 §8.3 records - and it then fails this check unless its **canonical
 * field values**, including `resultId` and `createdAt`, were pinned before v2 existed. So
 * the attack is not stopped by the shape reader; it is stopped here, which is what §8.3
 * says is the only thing that stops it.
 */
export type PinVerdict =
  | { readonly kind: "not-legacy" }
  | { readonly kind: "pinned" }
  | { readonly kind: "unpinned"; readonly reason: string };

export function decideLegacyPin(input: {
  readonly receipt: unknown;
  readonly pinFile: unknown;
  readonly hasher: Hasher;
}): PinVerdict {
  if (readReceiptShape(input.receipt).kind !== "legacy") return { kind: "not-legacy" };

  const problems = describePinFileProblems(input.pinFile);
  if (problems.length > 0) return { kind: "unpinned", reason: `${LEGACY_UNPINNED}:pin-file:${problems[0]}` };

  const pin = legacyPinOf(input.receipt, input.hasher);
  if (pin === null) return { kind: "unpinned", reason: `${LEGACY_UNPINNED}:pin-uncomputable` };
  if (!isPinned(input.pinFile, pin)) return { kind: "unpinned", reason: `${LEGACY_UNPINNED}:${pin}` };

  return { kind: "pinned" };
}

/**
 * Whether a value is a well-formed tagged digest.
 *
 * A type predicate rather than a plain boolean so a caller that passes this check gets a
 * `string` from the compiler instead of having to re-assert what it just proved.
 */
function isPin(value: unknown): value is string {
  return typeof value === "string" && PIN_PATTERN.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return [...Object.keys(value)].sort().join(",") === [...keys].sort().join(",");
}
