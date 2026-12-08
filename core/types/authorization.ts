/**
 * The proof that a pool may be simulated at all.
 *
 * ## Why this type exists at all
 *
 * A receipt that says "the engine produced this number" is only half a claim. The
 * other half is "this pool's mechanism was identified, its evidence was verified,
 * and the engine has a model for it". Phase 3.12 separates those: the computation
 * is replayable by anyone, and the *authorization* is the recorded decision that
 * the computation was allowed to happen.
 *
 * So an issued receipt carries this object, and the object is inside `resultHash`.
 * A verifier replaying the receipt therefore re-hashes the authorization too: a
 * receipt whose authorization was edited no longer reproduces its own hash.
 *
 * ## Why `family` is an engine model, not any mechanism family
 *
 * Phase 3.12's classification union allows a mechanism to declare `clmm`, `cp` or
 * `dlmm`, but only a `verified-supported` classification carries an authorization,
 * and that state is reachable only when `ENGINE_MODELS` contains the family. A
 * `dlmm` mechanism is `verified-unsupported` or `unresolved` — it has no
 * authorization to put in a receipt.
 *
 * So the field is typed as an engine model rather than as the wider family union.
 * That is not a narrowing of the contract; it is the contract's own consequence,
 * written down where the compiler can enforce it. A receipt claiming
 * `family: "dlmm"` would name a model the engine cannot run, and it must be
 * unrepresentable rather than merely wrong.
 *
 * ## Five primitives, deliberately
 *
 * Every field is a string. Nothing here is a class instance, a `Date`, or a nested
 * object, so `JSON.parse(JSON.stringify(receipt))` returns an authorization equal
 * to the one that was hashed. A prototype would be lost in transit and the
 * recomputed hash would differ for a reason nobody could see.
 */

/** The models the engine can actually run. Nothing outside this list may authorize. */
export const ENGINE_MODELS = ["clmm", "cp"] as const;

export type EngineModel = (typeof ENGINE_MODELS)[number];

/**
 * What a `verified-supported` classification hands to the receipt builder.
 *
 * `mechanismId` and `family` say which mechanism was identified and which model it
 * maps to. `registryVersion` and `registryHash` say which registry said so.
 * `classifiedAsOf` is the trusted instant the classification was made at — it is
 * inside the hash, so a replay reproduces the freshness decision rather than
 * re-deciding it against today's clock.
 */
export type Authorization = {
  readonly mechanismId: string;
  readonly family: EngineModel;
  readonly registryVersion: string;
  readonly registryHash: string;
  /** The injected clock's value at classification time. Inside `resultHash`. */
  readonly classifiedAsOf: string;
};

/** Every key an authorization must carry, and no others. */
export const AUTHORIZATION_KEYS: readonly string[] = [
  "mechanismId",
  "family",
  "registryVersion",
  "registryHash",
  "classifiedAsOf",
];

/**
 * The answer a surface gets before it may call the engine.
 *
 * ## Why this is a value and not a boolean
 *
 * A `true` would carry no proof. The authorized variant carries the
 * `Authorization` itself, which is the object `buildIssuanceReceipt` requires and
 * the object a reader can inspect for the mechanism, the registry revision and the
 * instant the decision was made. The refused variant carries the rule id, so a
 * screen can say which check failed instead of "not allowed".
 *
 * ## Why the two variants are the only two
 *
 * There is no `unknown`, no `pending` and no third state. A caller that has not
 * classified has no gate at all, and the compiler will not let it pretend: the
 * surfaces that need one take a `RunGate`, and a `RunGate` cannot be built without
 * answering the question.
 *
 * ## What this does not prove
 *
 * That the caller obtained the gate honestly. Only `gateRun` produces one from
 * committed evidence, and the surfaces take the *evidence* rather than a
 * classification wherever the surface owns the decision — see
 * `application/gate-run.ts`. A gate passed across a function boundary is a
 * decision someone already made, and the runtime assertions in the engine
 * surfaces exist for callers whose types were erased.
 */
export type RunGate =
  | { readonly ok: true; readonly authorization: Authorization }
  | { readonly ok: false; readonly rule: string; readonly reason: string };
