/**
 * `authorizeRun`: the last check before `simulate()` may be called.
 *
 * ## What this function is for, given `classify` already refused
 *
 * `classify` decides whether a pool *is* a pool the engine can calculate. This
 * function decides whether *this run* — this requested model, this snapshot — is
 * the run that classification authorised. Phase 3.12 §7.2 names three comparisons:
 *
 *   1. `authorization.family ∈ ENGINE_MODELS` — catches a family with no model (R41)
 *   2. `params.model === authorization.family` — catches a caller asking for a
 *      different model than was authorised
 *   3. `snapshotType === authorization.family` — catches the engine's own selection
 *      disagreeing, because `selectModel` forces `cp` on an `unknown` pool
 *
 * Comparison 3 is the A5 catch. Under this contract an `unknown` snapshot is
 * already `unresolved/R31`, so comparison 3 is a **second line** rather than the
 * first. Both are here because a design that relies on one check is one edit away
 * from relying on none — and the two are cheap.
 *
 * ## Why `params` is the whole `SimParams`, not just the model string
 *
 * Phase 3.12 §7.1 step 3 is `authorizeRun({ classification, snapshotType, params:
 * request.params })`. Taking the object and reading `.model` is what makes Stage C's
 * call site the one the contract documents; taking a bare string would make that
 * documented call compare an object to a string and refuse every run. The read is
 * guarded, so a malformed `params` is a refusal rather than a `TypeError`.
 *
 * ## Why this takes a `Classification` and not an `Authorization`
 *
 * This is the no-bypass property. There is no parameter through which a caller can
 * hand in an authorization it did not obtain from `classify`, because the parameter
 * is a classification and the only field carrying an authorization is the
 * `verified-supported` variant. A caller who wants to fabricate one has to
 * fabricate a `verified-supported` classification — which is a different act, and
 * one that `classify` is the only producer of.
 *
 * ## Why a refusal is a value and not an exception
 *
 * Stage C wires this into `runSimulation`, where a refusal becomes
 * `SimulationRefused` at the use-case boundary — the caller already handles one
 * error type there. Keeping this function total means the boundary decides how to
 * report, and Stage B can test the decision as a value without a `try`.
 *
 * ## Why a refused classification keeps its own rule
 *
 * A pool refused at R04 (no registry entry) must not be reported as R41
 * ("model not implemented") — the second sentence sends a reader looking for an
 * engine gap when the real finding is that nothing was ever recorded. So the
 * classification's own refusal is propagated, and R41 is only the fallback for a
 * structurally malformed value that carries no rule of its own.
 */
import { ENGINE_MODELS } from "../core/types/authorization.js";
import { refusalOf } from "../core/registry/rules.js";
import type { Classification } from "../core/types/classification.js";
import type { EngineModel } from "../core/types/authorization.js";
import type { RuleRefusal } from "../core/types/classification.js";

export type AuthorizeRunInput = {
  readonly classification: Classification;
  /** `snapshot.pool.type`, as the caller read it. */
  readonly snapshotType: unknown;
  /** The `SimParams` the run was requested with. `.model` is what is compared. */
  readonly params: unknown;
};

export type RunVerdict =
  | { readonly kind: "authorized"; readonly model: EngineModel; readonly family: EngineModel }
  | { readonly kind: "refused"; readonly refusal: RuleRefusal };

/**
 * Decides whether this run may proceed, and with which model.
 *
 * Total: any input produces a verdict. A malformed classification is a refusal,
 * never a `TypeError`, because Stage C must not be able to crash the use case by
 * passing a value it read from JSON.
 */
export function authorizeRun(input: AuthorizeRunInput): RunVerdict {
  const classification = input.classification;

  if (!isSupported(classification)) return { kind: "refused", refusal: refusalOfClassification(classification) };

  const family = classification.authorization.family;
  if (!isEngineModel(family)) return { kind: "refused", refusal: gateRefusal("R41", "model-not-implemented") };

  const requested = requestedModelOf(input.params);
  if (requested === null) return { kind: "refused", refusal: gateRefusal("R32", "params-unreadable") };
  if (requested !== family) {
    return { kind: "refused", refusal: gateRefusal("R32", "requested-model-differs-from-authorized") };
  }
  if (input.snapshotType !== family) {
    return { kind: "refused", refusal: gateRefusal("R32", "engine-selected-different-model") };
  }

  return { kind: "authorized", model: family, family };
}

/**
 * A refusal from the §7.2 gate, with the reason stated verbatim.
 *
 * `refusalOf` appends a detail to a **classify** rule's reason, so
 * `refusalOf("R32", "requested-model-differs-from-authorized")` would read
 * `snapshot-type-conflict:requested-model-differs-from-authorized` — the first half
 * of which describes a different check entirely. The §7.2 comparisons are the
 * authorization gate, not the 41 classification rules, and their reasons name the
 * disagreement directly. This is the shape the Phase 3.12 reference implementation
 * emits (`p312-2` §7.2, measured in §11), reproduced rather than paraphrased.
 */
function gateRefusal(rule: string, reason: string): RuleRefusal {
  return { rule, reason };
}

/**
 * The model the caller asked for, or `null` when `params` cannot say.
 *
 * `params` arrives from a request body or a form, so it is `unknown` here. A value
 * with no string `model` has not requested anything, and refusing it is the only
 * reading that cannot be mistaken for agreement.
 */
function requestedModelOf(params: unknown): string | null {
  if (typeof params !== "object" || params === null) return null;

  const model = (params as Readonly<Record<string, unknown>>).model;

  return typeof model === "string" ? model : null;
}

/**
 * Whether this classification may run at all.
 *
 * A structural check rather than a `state` comparison alone: the value may have
 * come from JSON, so a `verified-supported` with no authorization, or with an
 * authorization whose family is not a string, is refused here rather than crashing
 * on the next line.
 */
function isSupported(classification: Classification): classification is Extract<
  Classification,
  { state: "verified-supported" }
> {
  if (typeof classification !== "object" || classification === null) return false;
  if (classification.state !== "verified-supported") return false;

  const authorization = classification.authorization;
  if (typeof authorization !== "object" || authorization === null) return false;

  return typeof authorization.family === "string";
}

/**
 * The refusal a non-supported classification already carries, or R41 as a fallback.
 *
 * The fallback exists only for a value whose structure is broken: an `unresolved`
 * classification always has a refusal, but a caller whose types were erased could
 * hand in `{ state: "unresolved" }` with none.
 */
function refusalOfClassification(classification: Classification): RuleRefusal {
  if (typeof classification !== "object" || classification === null) return refusalOf("R41");

  const refusal = (classification as Readonly<Record<string, unknown>>).refusal;
  if (typeof refusal !== "object" || refusal === null) return refusalOf("R41");

  const { rule, reason } = refusal as Readonly<Record<string, unknown>>;
  if (typeof rule !== "string" || typeof reason !== "string") return refusalOf("R41");

  return { rule, reason };
}

function isEngineModel(value: string): value is EngineModel {
  return (ENGINE_MODELS as readonly string[]).includes(value);
}
