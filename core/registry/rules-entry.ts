/**
 * R01, R02, R04–R07: the registry as a structure, the clock, and the entry.
 *
 * ## Why R01 lists seven sections rather than one
 *
 * A registry with no `capabilities` map is not "a registry that fails R27 for
 * every pool" — it is not a registry. Refusing the whole document at R01 keeps
 * every later `registry.capabilities[id]` lookup honest: those rules can assume
 * the map exists and only have to ask whether the key is in it.
 *
 * `maxEvidenceAgeDays` is in that list for a specific reason. It is a **map of
 * limits**, and if it were allowed to be absent, "absent" and "present with no
 * entry" would take different paths and only one of them would be tested.
 *
 * ## Why `maxEvidenceAgeDays` is still required after R36 stopped reading it
 *
 * Phase 10.9.8 moved the freshness decision to `freshnessPolicy`, a validated document.
 * This map is now vestigial: R36 does not consult it, and the committed registry still
 * ships `{}`. It stays in `SECTIONS` because dropping the requirement would be a
 * **weakening** of R01 — a registry that omits the section would start passing a rule it
 * used to fail — and because the field is still present in every committed document, so
 * requiring it changes nothing observable. Removing it is a separate decision for whoever
 * deletes the field from the registry schema, and it should be made once, deliberately,
 * in a phase that also migrates the committed files.
 *
 * ## Why R07 is not a nicety
 *
 * Phase 3.12 §4.2 and §4.3 delete `entry.evidenceKind` and `entry.observedAt` and
 * call the deletion **structural**. It is structural only because R07 refuses any
 * key outside the allowed set. Without it, reintroducing `observedAt` would be
 * silently ignored — and a silently ignored second timestamp is the C4 attack
 * still available, merely ineffective. Refused, the attack is loud.
 */
import { isStrictInstant } from "../time/strict-instant.js";
import { refusalOf } from "./rules.js";
import {
  chain,
  digestOrNull,
  isNonEmptyString,
  isRecord,
  missingKeyOf,
  passed,
  stopped,
  unknownKeyOf,
} from "./guards.js";
import type { Stage } from "./guards.js";
import type { ClassifyInput } from "../types/classification.js";
import type {
  BaseContext,
  ClockContext,
  EntryContext,
  EntryKeysContext,
  RegistryEntry,
  RegistrySections,
} from "../types/registry.js";

/**
 * The complete allowed key set for a pool entry.
 *
 * `evidenceKind` and `observedAt` are absent **by construction**. That absence is
 * the closure of C3 and C4; R07 is what makes it enforced rather than intended.
 */
export const ENTRY_KEYS: readonly string[] = [
  "network",
  "poolAddress",
  "evidenceId",
  "programEvidenceId",
  "mechanismId",
  "layoutKey",
  "observedProgramId",
  "expiresAt",
  "lastRefresh",
];

/** The four identifiers the later rules index the registry by. */
const IDENTIFIER_KEYS = ["evidenceId", "mechanismId", "layoutKey", "observedProgramId"] as const;

/** The seven sections that must be records, plus the scalar `network`. */
const SECTIONS = [
  "mechanisms",
  "capabilities",
  "pools",
  "evidence",
  "layouts",
  "programs",
  "maxEvidenceAgeDays",
] as const;

/**
 * R01: the registry is a record with every section this contract reads.
 *
 * The digest is computed here because it must cover the **whole** document, and
 * here is the only place the whole document is in hand. A registry that cannot be
 * canonicalised — a `Date`, a function, a `NaN` — is `registry-malformed` rather
 * than an exception: the hash is what binds the authorization to a registry
 * revision, so a registry with no hash has nothing to bind.
 */
export function checkRegistryShape(registry: unknown, hasher: unknown, deriveProgramAddress: unknown): Stage<RegistrySections> {
  if (!isRecord(registry)) return stopped(refusalOf("R01"));
  if (!isNonEmptyString(registry.network)) return stopped(refusalOf("R01", "network"));

  const missing = SECTIONS.find((section) => !isRecord(registry[section]));
  if (missing !== undefined) return stopped(refusalOf("R01", missing));

  const registryHash = digestOrNull(hasher, registry);
  if (registryHash === null) return stopped(refusalOf("R01", "not-canonicalisable"));

  return passed({
    network: registry.network,
    registryVersion: versionOf(registry),
    registryHash,
    mechanisms: registry.mechanisms as RegistryEntry,
    capabilities: registry.capabilities as RegistryEntry,
    pools: registry.pools as RegistryEntry,
    evidence: registry.evidence as RegistryEntry,
    layouts: registry.layouts as RegistryEntry,
    programs: registry.programs as RegistryEntry,
    maxEvidenceAgeDays: registry.maxEvidenceAgeDays as RegistryEntry,
    // The two deployment policies travel with the hashed document. They are read as
    // `unknown` and validated by their own rules (R46/R47), so an absent or malformed
    // value refuses there rather than being silently coerced here.
    minCommitmentLevel: registry.minCommitmentLevel,
    approvedProviders: registry.approvedProviders,
    // R36: the freshness policy, validated by `freshnessPolicyOf` inside the rule. It is read
    // as `unknown` here for the same reason as the three policies above: this stage proves the
    // registry is a document, not that every field in it is well formed. A malformed policy is
    // R36's refusal, with a detail naming the field, rather than R01.
    freshnessPolicy: registry.freshnessPolicy,
    deriveProgramAddress,
  });
}

/**
 * The declared version, or `"0.0.0"`.
 *
 * A registry with no version is not refused. The version is a label carried into
 * the authorization for a reader; the **digest** is what binds the content. A
 * refusal here would hide the classification the caller asked for over a
 * cosmetic absence.
 */
function versionOf(registry: Readonly<Record<string, unknown>>): string {
  return isNonEmptyString(registry.registryVersion) ? registry.registryVersion : "0.0.0";
}

/** R02: `asOf` is a strict instant. Nothing is compared to an unparseable clock. */
export function checkAsOf(base: BaseContext): Stage<ClockContext> {
  if (!isStrictInstant(base.asOf)) return stopped(refusalOf("R02"));

  return passed({ ...base, asOf: base.asOf });
}

/**
 * R04: the pool entry exists under `<network>:<pool>`.
 *
 * The key is the network **and** the pool, so an entry for another network's pool
 * with the same address is a different key. R05 then proves the entry's own
 * `network` field agrees, which catches an entry filed under the right key with a
 * contradicting body.
 */
export function checkEntryExists(context: ClockContext): Stage<EntryContext> {
  if (!isNonEmptyString(context.pool)) return stopped(refusalOf("R04"));
  const entryKey = `${context.registry.network}:${context.pool}`;
  const entry = context.registry.pools[entryKey];
  if (!isRecord(entry)) return stopped(refusalOf("R04"));

  return passed({ ...context, pool: context.pool, entry, entryKey });
}

/** R05/R06/R07: the entry names this network, this pool, and only known keys. */
export function checkEntryFields(context: EntryContext): Stage<EntryContext> {
  if (context.entry.network !== context.registry.network) return stopped(refusalOf("R05"));
  if (context.entry.poolAddress !== context.pool) return stopped(refusalOf("R06"));

  const unknown = unknownKeyOf(context.entry, ENTRY_KEYS);
  if (unknown !== null) return stopped(refusalOf("R07", unknown));

  return passed(context);
}

/**
 * R07 again, for absence: an entry missing an identifier is not well formed.
 *
 * Checked once here rather than inside each rule, so a missing `evidenceId` is one
 * refusal with one name. Otherwise R08 would fire on `undefined` and report a
 * missing evidence record that the entry never named — sending a reader to look
 * for a file instead of a field.
 *
 * `expiresAt` and `lastRefresh` must be **present**, and may be `null`; `null` is
 * the recorded answer "no deadline" and "no refresh attempted", which is different
 * from a key nobody wrote.
 */
export function checkEntryKeys(context: EntryContext): Stage<EntryKeysContext> {
  const missing = IDENTIFIER_KEYS.find((key) => !isNonEmptyString(context.entry[key]));
  if (missing !== undefined) return stopped(refusalOf("R07", `missing-${missing}`));

  const absent = missingKeyOf(context.entry, ["expiresAt", "lastRefresh"]);
  if (absent !== null) return stopped(refusalOf("R07", `missing-${absent}`));

  return passed({
    ...context,
    evidenceId: context.entry.evidenceId as string,
    programEvidenceId: optionalString(context.entry.programEvidenceId),
    mechanismId: context.entry.mechanismId as string,
    layoutKey: context.entry.layoutKey as string,
    observedProgramId: context.entry.observedProgramId as string,
  });
}

/** A non-empty string, or `null` for `null`, `""`, or a non-string. */
function optionalString(value: unknown): string | null {
  return isNonEmptyString(value) ? value : null;
}

/**
 * Phase 1 — R01, R02, R04, R05, R06, R07.
 *
 * Takes the raw input because this phase is where `unknown` values stop being
 * unknown. Everything after it receives fields that have been proven.
 */
export function checkRegistryAndEntry(input: ClassifyInput): Stage<EntryKeysContext> {
  const base: BaseContext = {
    registry: PLACEHOLDER,
    pool: input.pool,
    asOf: input.asOf,
    snapshotType: input.snapshotType,
    artifacts: input.artifacts,
    hasher: input.hasher,
    deriveProgramAddress: input.deriveProgramAddress,
  };

  return chain(checkRegistryShape(input.registry, input.hasher, input.deriveProgramAddress), (registry) =>
    chain(checkAsOf({ ...base, registry }), (clock) =>
      chain(checkEntryExists(clock), (entry) =>
        chain(checkEntryFields(entry), (fields) => checkEntryKeys(fields)),
      ),
    ),
  );
}

/**
 * A stand-in `RegistrySections` for the moment before R01 has run.
 *
 * Only `BaseContext` needs it, and R01 replaces it before any rule reads it. It is
 * a named constant rather than an inline literal so a reader can see it is a
 * placeholder for one field and not an empty registry being classified.
 */
const PLACEHOLDER: RegistrySections = {
  network: "",
  registryVersion: "",
  registryHash: "",
  mechanisms: {},
  capabilities: {},
  pools: {},
  evidence: {},
  layouts: {},
  programs: {},
  maxEvidenceAgeDays: {},
};
