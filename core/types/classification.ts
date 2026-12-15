/**
 * The three-state classification, and the input the classifier reads.
 *
 * ## Why the variants differ in what they carry
 *
 * Phase 3.12 §6.1: `verified-unsupported` has **no `authorization` field**. That
 * is H2's closure. A caller cannot reach `buildIssuanceReceipt` by forgetting to
 * check a state, because for an unsupported pool there is no value to pass. The
 * type is the gate, and `buildIssuanceReceipt`'s runtime guard is the second
 * line for callers whose types were erased.
 *
 * `unresolved` carries only a refusal. It says "some rule failed", and names
 * which one, so the product can render a sentence a reader can act on instead of
 * an empty result card.
 *
 * ## Why the refusal has its own type
 *
 * `rule` is the stable discriminator — a test asserts an id, not a sentence — and
 * `reason` is the human string. Phase 3.11 M6 measured three shared ids and one
 * id that collided with a state name; `RULES` in `core/registry/rules.ts` is the
 * single table, and a test asserts every id is unique with no collision.
 */
import type { Hasher } from "../hash/digest.js";
import type { Authorization } from "./authorization.js";
import type { MechanismFamily } from "./mechanism.js";

/** One rule failing, named by id and explained in a sentence. */
export type RuleRefusal = {
  readonly rule: string;
  readonly reason: string;
};

/** Nothing could be established. No authorization exists. */
export type UnresolvedClassification = {
  readonly state: "unresolved";
  readonly refusal: RuleRefusal;
};

/**
 * The mechanism was identified and the engine has no model for it.
 *
 * Carries `mechanismId` and `family` so a screen can say *what* was identified —
 * that is the finding — and no `authorization`, so nothing can be issued.
 */
export type UnsupportedClassification = {
  readonly state: "verified-unsupported";
  readonly mechanismId: string;
  readonly family: MechanismFamily;
  readonly refusal: RuleRefusal;
};

/** The only variant that may reach a receipt. */
export type SupportedClassification = {
  readonly state: "verified-supported";
  readonly authorization: Authorization;
};

export type Classification =
  | UnresolvedClassification
  | UnsupportedClassification
  | SupportedClassification;

/**
 * Everything `classify` reads, as values rather than from the environment.
 *
 * The registry and the artifacts arrive as parsed values, and the hasher is
 * injected, so `classify` is a pure function: no filesystem, no clock, no
 * `node:crypto`. `asOf` is the caller's clock — the issuance path injects a
 * trusted one, and replay injects the instant recorded in the receipt.
 */
export type ClassifyInput = {
  readonly registry: unknown;
  readonly pool: unknown;
  readonly snapshotType: unknown;
  readonly asOf: unknown;
  readonly artifacts: unknown;
  readonly hasher: Hasher;
  /**
   * Derives a program-derived address from a program id and its loader, or `null`.
   *
   * Injected for the same reason `hasher` is: a PDA needs ed25519 curve arithmetic,
   * which lives in an SDK `core/` may not import. Optional in the type because a
   * caller that omits it is a state the contract must survive — R44 refuses it rather
   * than the classifier crashing or, worse, skipping the check. See
   * `core/registry/program-binding.ts`.
   */
  readonly deriveProgramAddress?: unknown;
};
