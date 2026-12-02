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
 *
 * Everything else — adapters, config loading, the use cases — stays out. The
 * smaller the surface, the fewer ways a verifier can disagree with the app.
 *
 * `sha256` lives in `adapters/` because it imports `node:crypto`; it is re-exported
 * here rather than reimplemented, so there is one hashing implementation in the
 * repository and the bundle cannot drift from the app.
 */
export { simulate } from "../core/engine/simulate.js";
export { canonicalize } from "../core/hash/canonicalize.js";
export { sha256 } from "../adapters/storage/sha256.js";
export { buildReceipt } from "./build-receipt.js";
export type { Receipt } from "./build-receipt.js";
