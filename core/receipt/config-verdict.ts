/**
 * P2-f — is this receipt's recorded configuration the verifier's configuration?
 *
 * ## What this compares, and what it deliberately does not
 *
 * A v2 receipt carries `configDigest`, and `configDigest` is inside `resultHash`, so
 * editing it breaks the receipt's own hash. That makes the digest **tamper-evident**.
 * It does not make it **current**: a receipt issued last month under a different
 * config still recomputes correctly today. Recomputing and current-policy compliance
 * are different questions, and this module answers the second one only.
 *
 * So the caller must not fold this verdict into `isMatch`. A receipt whose digest
 * differs from the running config has not failed integrity; it has been replayed
 * under a policy it was not issued under. The two are reported side by side and a
 * reader is told which one is which.
 *
 * ## Why a legacy receipt is `not-recorded`, not `unsupported`
 *
 * A legacy receipt was issued before the v2 contract existed and never names a
 * config at all. That is not a defect in the receipt and not a comparison the
 * verifier failed to make; there is simply no recorded config. Calling it
 * "unsupported" would read like a problem with this checkout's config, which is the
 * wrong thing to send a reader looking at. `not-recorded` says exactly what happened.
 *
 * ## Why an unreadable shape is `unsupported`
 *
 * A receipt that claims v2 but whose `configDigest` is missing or not a tagged digest
 * has no value to compare. The shape reader will refuse the receipt on its own; this
 * verdict says only that the config question could not be asked. It is never folded
 * into the integrity findings, so it cannot mask the structural refusal.
 */
import { readReceiptShape } from "./receipt-shape.js";

/** `sha256:` plus 64 lowercase hex characters. */
const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

/**
 * The config comparison, as a value.
 *
 * - `not-recorded` — a legacy receipt, which predates `configDigest`.
 * - `match` — the receipt names the config this verifier is running.
 * - `mismatch` — the receipt names a different config. Integrity is unaffected.
 * - `unsupported` — the receipt claims v2 but the comparison cannot be made.
 */
export type ConfigVerdict =
  | { readonly kind: "not-recorded" }
  | { readonly kind: "match"; readonly digest: string }
  | { readonly kind: "mismatch"; readonly recorded: string; readonly current: string }
  | { readonly kind: "unsupported"; readonly reason: string };

/**
 * Decides the verdict from the receipt and the verifier's own digest.
 *
 * `currentDigest` is `null` when the verifier could not compute its own config
 * digest. That is not a receipt finding: the verifier cannot ask the question, and
 * reporting "unsupported" is the honest answer.
 *
 * The shape reader decides legacy vs v2, so this module and the two verifiers cannot
 * disagree about which receipts are subject to the comparison. A malformed receipt
 * is left for the shape reader to refuse by name.
 */
export function decideConfigVerdict(input: {
  readonly receipt: unknown;
  readonly currentDigest: string | null;
}): ConfigVerdict {
  const shape = readReceiptShape(input.receipt);
  if (shape.kind === "legacy") return { kind: "not-recorded" };
  if (shape.kind === "malformed") {
    return { kind: "unsupported", reason: "receipt shape is unusable" };
  }

  const recorded = recordedDigest(input.receipt);
  if (recorded === null) return { kind: "unsupported", reason: "configDigest is not a tagged digest" };
  if (input.currentDigest === null) {
    return { kind: "unsupported", reason: "this verifier could not digest its own configuration" };
  }

  return recorded === input.currentDigest
    ? { kind: "match", digest: recorded }
    : { kind: "mismatch", recorded, current: input.currentDigest };
}

function recordedDigest(receipt: unknown): string | null {
  if (!isRecord(receipt)) return null;

  const value = receipt.configDigest;
  return typeof value === "string" && DIGEST_PATTERN.test(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
