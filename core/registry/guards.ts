/**
 * The total predicates every rule is built from.
 *
 * ## Why each stage returns a value rather than throwing
 *
 * Phase 3.12 §6.7: `classify` is pure, total and never throws. A caller that
 * catches broadly would read a `TypeError` as "no answer" and continue, so a
 * crash is worse than a refusal: it is indistinguishable from "nothing to see".
 * Every rule therefore returns `Stage<C>` — the context with one more field
 * validated, or the refusal that stopped it.
 *
 * ## Why `digestOrNull` exists
 *
 * Phase 3.11 M7: `canonicalize` throws on `undefined` fields and on non-finite
 * numbers, and an artifact comes off a filesystem. Every digest call is wrapped,
 * so a malformed value becomes `null` and the rule that needed the digest refuses
 * it by name. The probe's first draft of its own receipt recomputation crashed on
 * exactly this, which is why the guard is at every call rather than at one.
 */
import { digestWith } from "../hash/digest.js";
import type { Hasher } from "../hash/digest.js";
import type { RuleRefusal } from "../types/classification.js";
import { ENGINE_MODELS } from "../types/authorization.js";
import type { EngineModel } from "../types/authorization.js";

/** One day in the unit `Date.parse` returns. Freshness intervals are in days. */
export const DAY_MS = 86_400_000;

/** A stage's answer: the context plus one validated field, or a refusal. */
export type Stage<C> =
  | { readonly ok: true; readonly context: C }
  | { readonly ok: false; readonly refusal: RuleRefusal };

export function passed<C>(context: C): Stage<C> {
  return { ok: true, context };
}

export function stopped<C>(refusal: RuleRefusal): Stage<C> {
  return { ok: false, refusal };
}

/**
 * Runs `next` only when `stage` succeeded, otherwise passes the refusal through.
 *
 * This is what lets `classify` be a list of rules rather than a pyramid of `if`
 * statements, and it is why a refusal cannot be swallowed by a later stage: the
 * type has nowhere to put a context when `ok` is `false`.
 */
export function chain<A, B>(stage: Stage<A>, next: (context: A) => Stage<B>): Stage<B> {
  if (!stage.ok) return { ok: false, refusal: stage.refusal };

  return next(stage.context);
}

/** A JSON object, and not an array, `null`, a function, or a class instance. */
export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** The first key of `value` that `allowed` does not name, or `null` if none. */
export function unknownKeyOf(value: Readonly<Record<string, unknown>>, allowed: readonly string[]): string | null {
  return Object.keys(value).find((key) => !allowed.includes(key)) ?? null;
}

/** The first key of `required` that `value` does not carry, or `null` if none. */
export function missingKeyOf(value: Readonly<Record<string, unknown>>, required: readonly string[]): string | null {
  return required.find((key) => !Object.hasOwn(value, key)) ?? null;
}

/** `sha256:` followed by 64 lowercase hex characters. The only accepted digest. */
export function isDigest(value: unknown): boolean {
  return typeof value === "string" && /^sha256:[0-9a-f]{64}$/.test(value);
}

/**
 * True when `value` is one of the models the engine can run.
 *
 * Deliberately narrower than `MECHANISM_FAMILIES`: `dlmm` is a real mechanism
 * with no engine model, so it must never satisfy this predicate. Phase 3.12 §7.2
 * comparison 1 (R41).
 */
export function isEngineModel(value: unknown): value is EngineModel {
  return typeof value === "string" && (ENGINE_MODELS as readonly string[]).includes(value);
}

/**
 * A canonical digest, or `null` when the value cannot be hashed at all.
 *
 * Both boundaries are guarded: a non-function hasher and a value `canonicalize`
 * refuses. A `null` is never "no hash yet" — it is "this value is not hashable",
 * and the caller refuses with the rule that needed it.
 */
export function digestOrNull(hasher: unknown, value: unknown): string | null {
  if (typeof hasher !== "function") return null;

  try {
    return digestWith(hasher as Hasher, value);
  } catch {
    return null;
  }
}
