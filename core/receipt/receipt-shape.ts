/**
 * The two receipt shapes, and the one function that says which one a value is.
 *
 * ## Why this is one module instead of a check in each verifier
 *
 * Phase 3.11 measured the failure directly: `application/verify-result.ts` and
 * `scripts/verify.mjs` each decided for themselves what a valid receipt looked
 * like, so "is this receipt well formed" had two answers. A receipt could be
 * malformed to one and acceptable to the other, and the pair would disagree about
 * a fact rather than about a computation.
 *
 * Now there is one reader. Both verifiers call `readReceiptShape` and act on its
 * verdict, so they cannot disagree.
 *
 * ## Why `schema` is the discriminator and not `engineVersion`
 *
 * A version bump cannot mark v2, because `SimulateOutput.engineVersion` is inside
 * `result`, so changing `config.version` alone already moves `resultHash` twice
 * over. Measured in Phase 3.9: `1.0.0` → `1.0.1` produces two findings against the
 * committed fixture. `schema` is a payload key that no engine output contains, so
 * it can mark the shape without touching the arithmetic.
 *
 * ## What is refused, and why each refusal has its own name
 *
 * A hybrid — `schema` present but `authorization` or `configDigest` missing, or the
 * reverse — is `malformed`, never "legacy". If a dropped field could fall back to the
 * legacy shape, then deleting fields would downgrade a receipt, and the legacy path
 * would be an issuance path by another name.
 *
 * P2-a strengthened this without being asked to: the residual used to be that deleting
 * **both** `schema` and `authorization` left a receipt structurally identical to a
 * genuine legacy receipt. Three keys now have to be deleted, and the third is the one
 * that names the config. Only the pin whitelist still rejects the fully stripped form,
 * and the pin whitelist is a separate control (Phase 3.12 §8.3).
 */
import { AUTHORIZATION_KEYS, ENGINE_MODELS } from "../types/authorization.js";
import { isStrictInstant } from "../time/strict-instant.js";
import type { Authorization } from "../types/authorization.js";

/** The eight keys every receipt has carried since the first one was written. */
export const LEGACY_RECEIPT_KEYS: readonly string[] = [
  "resultId",
  "engineVersion",
  "snapshotHash",
  "pool",
  "date",
  "params",
  "resultHash",
  "createdAt",
];

/** The legacy eight plus the three that make a receipt an issuance. */
export const ISSUED_RECEIPT_KEYS: readonly string[] = [
  ...LEGACY_RECEIPT_KEYS,
  "schema",
  "authorization",
  "configDigest",
];

/** The only value `schema` may take. */
export const RECEIPT_SCHEMA_V2 = "receipt/v2";

export type ReceiptShape =
  | { readonly kind: "legacy" }
  | { readonly kind: "v2" }
  | { readonly kind: "malformed"; readonly problems: readonly string[] };

/**
 * Classifies a parsed receipt by its own keys.
 *
 * Takes `unknown` rather than a typed receipt on purpose: the whole point is to be
 * callable on JSON that has not been trusted yet.
 */
export function readReceiptShape(value: unknown): ReceiptShape {
  if (!isRecord(value)) return malformed("not-an-object");

  const hasSchema = Object.hasOwn(value, "schema");
  const hasAuthorization = Object.hasOwn(value, "authorization");

  if (!hasSchema) return readLegacy(value, hasAuthorization);

  return readIssued(value, hasAuthorization);
}

/**
 * No `schema`. Either a genuine legacy receipt, or a receipt that lost its marker.
 *
 * A stray `authorization` is refused rather than ignored: it is the signature of a
 * v2 receipt whose `schema` was stripped, and accepting it would make the strip a
 * way to move a receipt onto the weaker path.
 */
function readLegacy(value: Record<string, unknown>, hasAuthorization: boolean): ReceiptShape {
  if (hasAuthorization) return malformed("legacy-with-authorization");
  if (!hasExactlyKeys(value, LEGACY_RECEIPT_KEYS)) return malformed("legacy-key-set");

  return { kind: "legacy" };
}

/**
 * `schema` present. It must be the one known value, it must be accompanied by an
 * authorization and a config digest, and both must themselves be complete.
 *
 * The order of the checks is the order a reader would ask them: is the marker one I
 * know, does the receipt carry the fields that marker promises, is each field usable.
 */
function readIssued(value: Record<string, unknown>, hasAuthorization: boolean): ReceiptShape {
  if (value.schema !== RECEIPT_SCHEMA_V2) return malformed("unknown-schema");
  if (!hasAuthorization) return malformed("v2-missing-authorization");
  if (!hasExactlyKeys(value, ISSUED_RECEIPT_KEYS)) return malformed("v2-key-set");

  const problems = describeIssuedProblems(value);
  if (problems.length > 0) return { kind: "malformed", problems };

  return { kind: "v2" };
}

/**
 * Every reason a v2 receipt's non-key-set fields are unusable, by field name.
 *
 * `configDigest` is checked for **form only** — a tagged `sha256:` digest — and not
 * against any config. Comparing it to the verifier's own config is roadmap P2-f, and
 * it is a separate item: this reader answers "is this receipt well formed", not "was
 * it produced under the config I am holding". Keeping the two questions apart is what
 * lets a receipt from another config be reported as a *finding* by P2-f rather than as
 * a malformed file here.
 */
function describeIssuedProblems(value: Record<string, unknown>): readonly string[] {
  const authorization = describeAuthorizationProblems(value.authorization);
  const digest = isDigest(value.configDigest) ? [] : ["configDigest"];

  return [...authorization, ...digest];
}

/**
 * Every reason an authorization is unusable, by field name.
 *
 * Returned as a list rather than thrown one at a time so a reader sees all of it
 * at once, and so the caller's `problems` array has one shape whether the receipt
 * failed on its key set or on a field inside it.
 */
export function describeAuthorizationProblems(value: unknown): readonly string[] {
  if (!isRecord(value)) return ["authorization-not-an-object"];
  if (!hasExactlyKeys(value, AUTHORIZATION_KEYS)) return ["authorization-key-set"];

  const checks: readonly (readonly [string, boolean])[] = [
    ["authorization.mechanismId", typeof value.mechanismId === "string" && value.mechanismId.length > 0],
    ["authorization.family", isEngineModel(value.family)],
    ["authorization.registryVersion", typeof value.registryVersion === "string"],
    ["authorization.registryHash", isDigest(value.registryHash)],
    ["authorization.classifiedAsOf", isStrictInstant(value.classifiedAsOf)],
  ];

  return checks.filter(([, holds]) => !holds).map(([name]) => name);
}

/**
 * Narrows an authorization for a caller that has already read the shape.
 *
 * The reader above has validated every field, so this is the cast that follows a
 * check rather than one that replaces it. Kept separate so the validation stays
 * usable on untrusted input while the builder can work with the real type.
 */
export function asAuthorization(value: unknown): Authorization {
  if (describeAuthorizationProblems(value).length > 0) {
    throw new Error("asAuthorization: called on an authorization that was not validated first.");
  }

  return value as Authorization;
}

function isEngineModel(value: unknown): boolean {
  return typeof value === "string" && (ENGINE_MODELS as readonly string[]).includes(value);
}

function isDigest(value: unknown): boolean {
  return typeof value === "string" && /^sha256:[0-9a-f]{64}$/.test(value);
}

function malformed(problem: string): ReceiptShape {
  return { kind: "malformed", problems: [problem] };
}

/**
 * Exact key set, compared as sorted lists.
 *
 * Not `every key is known` — a missing key must fail too. A receipt that lost
 * `resultHash` is not a receipt with fewer fields; it is a value that cannot be
 * verified, and saying so early is cheaper than a hash comparison against
 * `undefined`.
 */
export function hasExactlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return sorted(Object.keys(value)) === sorted(keys);
}

function sorted(keys: readonly string[]): string {
  return [...keys].sort().join(",");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
