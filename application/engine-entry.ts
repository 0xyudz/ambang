/**
 * The bundle entry for `scripts/verify.mjs`.
 *
 * A judge's machine has no TypeScript toolchain, no network and no API key, so
 * the verifier cannot import `core/` directly. It imports one prebuilt ES module
 * instead, and this file is the exact surface that module exposes:
 *
 *     simulate      the pure engine
 *     canonicalize  the one serialization the hash is defined over
 *     sha256        the tagged digest implementation
 *     buildReceipt     the receipt builder, so the hash payload has one definition
 *     parseMemoText    the memo parser, so the chain reader reads what the writer wrote
 *
 * Everything else — adapters, config loading, the use cases — stays out. The
 * smaller the surface, the fewer ways a verifier can disagree with the app.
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
export { buildReceipt } from "./build-receipt.js";
export { parseMemoText } from "../core/memo/memo-text.js";
export type { Receipt } from "./build-receipt.js";
