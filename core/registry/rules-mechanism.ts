/**
 * R24–R32: the mechanism record and the capability record, kept apart.
 *
 * ## The distinction this file exists to preserve
 *
 * R25 validates `mechanism.family` against `MECHANISM_FAMILIES` —
 * `["clmm","cp","dlmm"]` — because that is the set of mechanisms a registry may
 * **identify**. R41 (in `rules-program.ts`) asks whether the engine has a **model**
 * for that family, against `ENGINE_MODELS = ["clmm","cp"]`.
 *
 * These are different questions and must not share a union. If R25 used
 * `ENGINE_MODELS`, a perfectly valid DLMM mechanism record would be refused as
 * `mechanism-record-malformed` — the record is not malformed, the engine simply
 * cannot calculate it. Phase 3.13 Stage A carried this forward as clarification
 * O3; §6.3 (R25) and §7.2 line 933 (R41) are the two contract clauses.
 *
 * So a DLMM mechanism is **recognised** here and **refused** later, and the refusal
 * it produces is `verified-unsupported` or `unresolved/R31`, never
 * `mechanism-record-malformed`.
 *
 * ## Why capability is separate from mechanism
 *
 * A mechanism record says what the pool *is*. A capability record says what the
 * engine can *do* about it. Splitting them is what lets a DLMM mechanism be
 * identified while the engine honestly reports it has no model — one fact
 * (`family: "dlmm"`) and a different fact (`modelAvailable: false`).
 *
 * ## Why `modelAvailable` must be a boolean and nothing else
 *
 * Phase 3.11 H4: the field was fail-open, so `"true"`, `1`, `null` and absent all
 * read as "supported". R30 accepts only `true` and `false`. `false` is a
 * legitimate answer (the engine has no model); everything else is
 * `unresolved/model-availability-not-boolean`, because a capability that cannot say
 * whether it is available has not answered the question.
 */
import { MECHANISM_FAMILIES } from "../types/mechanism.js";
import type { MechanismFamily } from "../types/mechanism.js";
import { refusalOf } from "./rules.js";
import { chain, isRecord, passed, stopped } from "./guards.js";
import type { Stage } from "./guards.js";
import type { CapabilityContext, LayoutContext, MechanismContext } from "../types/registry.js";

/**
 * R24/R25: the mechanism record exists, and its family is one a registry may name.
 *
 * R25's refusal detail carries the offending value because "family is wrong" is
 * not actionable and `family=unknown` is: it tells a reader the record used the
 * `PoolType` member where a mechanism family belongs.
 */
export function checkMechanism(context: LayoutContext): Stage<MechanismContext> {
  const record = context.registry.mechanisms[context.mechanismId];
  if (!isRecord(record)) return stopped(refusalOf("R24"));
  if (!isMechanismFamily(record.family)) {
    return stopped(refusalOf("R25", `family=${describe(record.family)}`));
  }
  if (record.layoutKey !== context.layoutKey) return stopped(refusalOf("R26"));

  return passed({
    ...context,
    mechanism: { mechanismId: context.mechanismId, family: record.family },
  });
}

/**
 * R27/R28/R29/R30: the capability record exists, names itself, does not contradict
 * the family, and says plainly whether a model is available.
 *
 * Order matters. R29 (`engineModel` contradicts `family`) is checked before R30 so a
 * record saying `family: "dlmm", engineModel: "clmm"` is reported as a
 * contradiction rather than as a missing availability flag — the contradiction is
 * the more specific finding, and a reader who sees it knows the record was written
 * by hand and got the pair wrong.
 */
export function checkCapability(context: MechanismContext): Stage<CapabilityContext> {
  const record = context.registry.capabilities[context.mechanismId];
  if (!isRecord(record)) return stopped(refusalOf("R27"));
  if (record.mechanismId !== context.mechanismId) return stopped(refusalOf("R28", "mechanismId"));
  if (record.engineModel !== null && record.engineModel !== context.mechanism.family) {
    return stopped(refusalOf("R29"));
  }
  if (typeof record.modelAvailable !== "boolean") return stopped(refusalOf("R30"));

  return passed({ ...context, capability: { modelAvailable: record.modelAvailable } });
}

/**
 * R31/R32: the snapshot's own pool type is recorded, and agrees with the family.
 *
 * R31 is the A5 catch's first line: `PoolType` is `"clmm" | "cp" | "unknown"`, and
 * `selectModel` forces `cp` on an `unknown` pool. Refusing `unknown` here means a
 * pool whose type nobody recorded never reaches the engine, so the silent
 * substitution A5 described is unreachable.
 *
 * This is also why a DLMM pool is `unresolved` rather than `verified-unsupported`:
 * `PoolType` has no `dlmm` member, so a DLMM pool's snapshot says `unknown`, and R31
 * refuses before capability is consulted. That is Phase 3.12 §6.2's "H2c a dlmm
 * pool is unresolved, never verified-unsupported", and it follows from the snapshot
 * type rather than being a choice made here.
 */
export function checkSnapshotType(context: CapabilityContext): Stage<CapabilityContext> {
  if (context.snapshotType !== "clmm" && context.snapshotType !== "cp") {
    return stopped(refusalOf("R31"));
  }
  if (context.snapshotType !== context.mechanism.family) return stopped(refusalOf("R32"));

  return passed(context);
}

function isMechanismFamily(value: unknown): value is MechanismFamily {
  return typeof value === "string" && (MECHANISM_FAMILIES as readonly string[]).includes(value);
}

/** A JSON-safe rendering for a refusal detail, so no value can make this throw. */
function describe(value: unknown): string {
  if (typeof value === "string") return value === "" ? "<empty>" : value;
  if (value === undefined) return "<absent>";
  if (value === null) return "null";
  if (typeof value === "object") return "<object>";

  return String(value);
}

/**
 * Phase 4 — R24 through R32.
 *
 * What the pool *is* (mechanism, family, layout ownership), then what the engine
 * can *do* about it (capability), then whether the snapshot agrees. R31 is the A5
 * catch: an `unknown` snapshot is refused before the engine could substitute `cp`.
 */
export function checkMechanismAndType(context: LayoutContext): Stage<CapabilityContext> {
  return chain(checkMechanism(context), (mechanism) =>
    chain(checkCapability(mechanism), (capability) => checkSnapshotType(capability)),
  );
}
