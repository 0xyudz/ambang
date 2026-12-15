/**
 * The bundle entry for `scripts/verify.mjs`.
 *
 * A judge's machine has no TypeScript toolchain, no network and no API key, so
 * the verifier cannot import `core/` directly. It imports one prebuilt ES module
 * instead, and this file is the exact surface that module exposes:
 *
 *     simulate          the pure engine
 *     canonicalize      the one serialization the hash is defined over
 *     sha256            the tagged digest implementation
 *     recomputeReceipt  replay, so the hash payload has one definition
 *     readReceiptShape  the shape reader, so both verifiers agree on the key set
 *     decideLegacyPin   P3, so both verifiers agree on what "pinned" means
 *     decideConfigVerdict P2-f, so both verifiers agree on config comparison
 *     parseMemoText     the memo parser, so the chain reader reads what the writer wrote
 *
 * Everything else — adapters, config loading, the use cases — stays out. The
 * smaller the surface, the fewer ways a verifier can disagree with the app.
 *
 * ## Why `decideLegacyPin` is here and `legacyPinOf` is not
 *
 * The CLI must apply the pin rule, and it must apply the *same* rule the app applies.
 * Exposing the decision rather than the primitive is the point: a CLI given only
 * `legacyPinOf` would have to write the comparison and the pin-file validation itself,
 * and that is how the two verifiers came to disagree about receipt shape in Phase 3.11.
 * One function, one answer.
 *
 * ## Why `buildIssuanceReceipt` is deliberately absent
 *
 * Phase 3.12 §3.2: the offline verifier has no business minting anything. It is
 * handed a receipt and asked whether the receipt is right; an issuance function on
 * its surface would be a way to produce a receipt that no classification authorized.
 * The absence is the control, not a convention — `scripts/verify.mjs` cannot call a
 * function it was never given.
 *
 * `recomputeReceipt` is here instead, and its return type has no receipt fields, so
 * even the replay path cannot be turned into a minter.
 *
 * `sha256` lives in `adapters/` because it imports `node:crypto`; it is re-exported
 * here rather than reimplemented, so there is one hashing implementation in the
 * repository and the bundle cannot drift from the app.
 *
 * `parseMemoText` is here for the same reason. `scripts/verify.mjs` reads a memo
 * back from the chain through plain JSON-RPC, and it must accept exactly the text
 * `adapters/solana/memo.ts` writes. Handing it the app's own parser is the only
 * arrangement where "the verifier says the memo is malformed" cannot be a
 * disagreement about the format rather than a finding about the chain.
 */
export { simulate } from "../core/engine/simulate.js";
export { canonicalize } from "../core/hash/canonicalize.js";
export { sha256 } from "../adapters/storage/sha256.js";
export { recomputeReceipt } from "./replay-receipt.js";
export { readReceiptShape } from "../core/receipt/receipt-shape.js";
export { decideLegacyPin, LEGACY_UNPINNED } from "../core/receipt/legacy-pin.js";
export { decideConfigVerdict } from "../core/receipt/config-verdict.js";
export { parseMemoText } from "../core/memo/memo-text.js";
export type { ReplayInput, ReplayOutcome } from "./replay-receipt.js";
export type { ReceiptShape } from "../core/receipt/receipt-shape.js";
export type { PinVerdict } from "../core/receipt/legacy-pin.js";
export type { ConfigVerdict } from "../core/receipt/config-verdict.js";
export type { IssuedReceipt, LegacyReceipt, Receipt } from "./build-receipt.js";
