/**
 * The two hash payloads, as two literals rather than one builder with a flag.
 *
 * ## Why the legacy payload must not gain a field
 *
 * The committed fixture `tests/fixtures/receipt-sample.json` was hashed over
 * exactly `{engineVersion, snapshotHash, params, result}`. Its `resultHash` is
 * `sha256:c7ade67e…bbd5b2`, and every historical receipt a reader may hold was
 * hashed the same way. Adding a single key to this object would move all of them
 * from `MATCH` to `MISMATCH` — not because anything became wrong, but because the
 * question changed.
 *
 * So the legacy payload is frozen at four keys, and the v2 payload is a different
 * literal with two more. A caller cannot choose a shape at runtime: the function
 * name decides it.
 *
 * ## Why `schema` is inside the payload
 *
 * If `schema` were outside the hash, an attacker could flip it and change which
 * payload a verifier rebuilds. Inside the hash, the marker is part of what is
 * signed by the digest: a v2 receipt whose `schema` was edited to something else
 * no longer reproduces its own `resultHash`, so the shape and the hash agree by
 * construction.
 *
 * ## Why `authorization` is inside the payload
 *
 * Same argument, and it is the reason the whole phase exists. The authorization is
 * the record of *why this pool was allowed to run*. If it were outside the hash, a
 * receipt could carry a valid computation and an invented authorization, and a
 * verifier would have nothing to compare. Inside the hash, editing it breaks
 * `resultHash`.
 *
 * ## Why `configDigest` is inside the payload, and only in the v2 one
 *
 * P2-a. `config` reaches the arithmetic — `costs.slippageCoefficient`,
 * `costs.slippageCap`, `costs.swapFee`, the `tvlBand` factors, the score weights and
 * bands, the lookback clamp — and before this key existed a receipt could not say
 * which `config.json` produced its numbers. Two configs differing only in a field the
 * engine never reads (measured: `quota.requestsPerMinute`) produced byte-identical
 * receipts.
 *
 * It is the **digest** of the config rather than the config itself: the file is
 * large, its contents are already committed, and a digest commits to all of it
 * without embedding a copy in every receipt. `digestWith(hasher, config)` is
 * `sha256` over `canonicalize(config)`, so the value is stable across key order and
 * refuses anything `canonicalize` cannot represent.
 *
 * It is absent from the legacy payload for the reason at the top of this file: a
 * historical receipt hashed over four keys, and a fifth would move every one of them
 * from `MATCH` to `MISMATCH`. A legacy receipt therefore says nothing about its
 * config, and that limitation is stated rather than papered over.
 */
import type { Authorization } from "../types/authorization.js";
import type { SimParams } from "../types/sim-params.js";
import type { SimulateOutput } from "../types/simulate-io.js";
import { RECEIPT_SCHEMA_V2 } from "./receipt-shape.js";

export type LegacyPayload = {
  readonly engineVersion: string;
  readonly snapshotHash: string;
  readonly params: SimParams;
  readonly result: SimulateOutput;
};

export type IssuedPayload = LegacyPayload & {
  readonly schema: typeof RECEIPT_SCHEMA_V2;
  readonly authorization: Authorization;
  /** `sha256:<64 hex>` over `canonicalize(config)`. See the header. */
  readonly configDigest: string;
};

/**
 * What a caller supplies to build an issued payload.
 *
 * The `schema` key is absent on purpose: the payload's own name decides it, so a
 * caller cannot write a payload whose marker disagrees with the function that
 * produced it. `IssuedPayload` (the return type) is the only thing that carries one.
 *
 * `configDigest` **is** required here. A v2 payload without one is unrepresentable
 * rather than merely discouraged, which is what stops a call site from quietly
 * issuing a receipt that cannot name its config.
 */
export type IssuedPayloadInput = LegacyPayload & {
  readonly authorization: Authorization;
  readonly configDigest: string;
};

/** The frozen four-key payload. Every receipt written before v2 hashes over this. */
export function legacyPayload(fields: LegacyPayload): LegacyPayload {
  return {
    engineVersion: fields.engineVersion,
    snapshotHash: fields.snapshotHash,
    params: fields.params,
    result: fields.result,
  };
}

/** The v2 payload: the same four keys plus the marker, the authorization and the config digest. */
export function issuedPayload(fields: IssuedPayloadInput): IssuedPayload {
  return {
    schema: RECEIPT_SCHEMA_V2,
    engineVersion: fields.engineVersion,
    snapshotHash: fields.snapshotHash,
    params: fields.params,
    result: fields.result,
    authorization: fields.authorization,
    configDigest: fields.configDigest,
  };
}
