/**
 * The registry as `classify` sees it: sections that passed R01, and nothing else.
 *
 * ## Why every value here is `unknown` rather than a typed record
 *
 * The registry is a file in this repository, and a file can be edited. Phase 3.9
 * measured that a single bad edit to a committed JSON file was reachable as a
 * `TypeError` from the classifier. A type that says `network: string` about
 * unparsed JSON is a lie the compiler believes; `unknown` forces each rule to
 * check the field it reads, which is exactly where the refusal belongs.
 *
 * The context types below therefore carry only what a rule has **already
 * validated**. `ClockContext.asOf` is a `string` because R02 proved it is a strict
 * instant; `MechanismContext.mechanism.family` is a `MechanismFamily` because R25
 * proved it is in the union. Everything else stays `unknown` until its rule runs,
 * so a later rule cannot read a field that has not been checked — it does not
 * have it, and the compiler says so.
 *
 * ## Why the chain is a chain of types
 *
 * Each stage returns the previous context plus one validated field. That is how
 * the rule order in Phase 3.12 §6.6 becomes a property of the code rather than a
 * convention a future edit could quietly reorder: reordering a check means
 * reordering the types, which does not compile.
 */
import type { MechanismFamily } from "./mechanism.js";

/** A parsed JSON object from the registry, with no field promises. */
export type RegistryEntry = Readonly<Record<string, unknown>>;

/** What R01 proved: the seven sections are records, and the scalars are strings. */
export type RegistrySections = {
  readonly network: string;
  readonly registryVersion: string;
  /** `sha256:` over the canonical registry. Consistency only; never authorship. */
  readonly registryHash: string;
  readonly mechanisms: RegistryEntry;
  readonly capabilities: RegistryEntry;
  readonly pools: RegistryEntry;
  readonly evidence: RegistryEntry;
  readonly layouts: RegistryEntry;
  readonly programs: RegistryEntry;
  readonly maxEvidenceAgeDays: RegistryEntry;
  /**
   * C-9 deployment policy: the minimum acceptable RPC commitment level.
   *
   * Absent means "no policy supplied", which leaves commitment unenforced. A present
   * value is validated by R46 against the artifact's own `request.commitment`. It is
   * carried here (not read from the environment inside `classify`) because R01 hashes
   * the whole registry document, so a policy merged in before hashing is bound to
   * `registryHash` and therefore to every authorization and receipt it produced.
   */
  readonly minCommitmentLevel?: unknown;
  /**
   * P2-e deployment policy: the approved RPC provider hosts.
   *
   * Absent means "no policy supplied", leaving provider approval unenforced. Present,
   * R47 requires the evidence to name an approved provider. Carried for the same
   * digest-binding reason as `minCommitmentLevel`.
   */
  readonly approvedProviders?: unknown;
  /**
   * R36 deployment policy: the evidence freshness policy, as a document.
   *
   * Absent means "no policy supplied", which refuses every pool at R36 by name — the correct
   * fail-closed state for a repository that commits no policy. Present, it is validated by
   * `freshnessPolicyOf` inside R36, so a malformed policy is reported as a malformed policy
   * rather than as a missing one. Carried here so the value is bound to `registryHash` like the
   * other three policies.
   */
  readonly freshnessPolicy?: unknown;
};

/** What the caller passed, before any rule has looked at it. */
export type BaseContext = {
  readonly registry: RegistrySections;
  readonly pool: unknown;
  readonly asOf: unknown;
  /** `snapshot.pool.type`. R31/R32 constrain it; it is not trusted here. */
  readonly snapshotType: unknown;
  /** The artifact store: path -> file text, or a marker for an unreadable file. */
  readonly artifacts: unknown;
  /** Injected so `classify` stays pure. A non-function is refused, not thrown. */
  readonly hasher: unknown;
  /**
   * Injected PDA deriver, `unknown` for the same reason `hasher` is. R44 refuses a
   * non-function by name rather than calling it.
   */
  readonly deriveProgramAddress: unknown;
};

/** What R02 proved: the clock is a strict instant. */
export type ClockContext = BaseContext & {
  readonly asOf: string;
};

/** What R04/R05/R06/R07 proved: the entry exists and names this pool. */
export type EntryContext = ClockContext & {
  readonly pool: string;
  readonly entry: RegistryEntry;
  readonly entryKey: string;
};

/**
 * What the entry's required keys proved: the five identifiers the later rules
 * index by, as strings. `programEvidenceId` is `null` when the entry names none.
 */
export type EntryKeysContext = EntryContext & {
  readonly evidenceId: string;
  readonly programEvidenceId: string | null;
  readonly mechanismId: string;
  readonly layoutKey: string;
  readonly observedProgramId: string;
};

export type EvidenceContext = EntryKeysContext & {
  readonly evidence: RegistryEntry;
  /** `null` when the entry names no program evidence, or names a missing one. */
  readonly programEvidence: RegistryEntry | null;
};

/** What R37 proved: the two timestamps this contract parses are real instants. */
export type TimestampContext = EvidenceContext & {
  readonly observedAt: string;
  readonly expiresAt: string | null;
};

export type ArtifactContext = TimestampContext & {
  readonly artifact: RegistryEntry;
};

/** The account bytes R22/R23 measure. Decoded once, in R17. */
export type AccountData = {
  readonly owner: string;
  readonly bytes: readonly number[];
};

export type AccountContext = ArtifactContext & {
  readonly account: AccountData;
};

export type LayoutContext = AccountContext & {
  readonly layout: RegistryEntry;
};

/** What R25 proved: a real mechanism id, and a family in the wide union. */
export type MechanismRecord = {
  readonly mechanismId: string;
  readonly family: MechanismFamily;
};

export type MechanismContext = LayoutContext & {
  readonly mechanism: MechanismRecord;
};

/** What R30 proved: a boolean, never `"true"`, `1`, `null` or absent. */
export type CapabilityRecord = {
  readonly modelAvailable: boolean;
};

export type CapabilityContext = MechanismContext & {
  readonly capability: CapabilityRecord;
};

export type ProgramContext = CapabilityContext & {
  readonly program: RegistryEntry;
};

/**
 * What R34 proved: the program-deployment artifact is readable and its bytes match the
 * registry's `programDataHash`.
 *
 * Split out from `ProgramContext` so R42–R44 can read the artifact while still being
 * unable to read a field R34 has not validated. `deployment` is the parsed artifact;
 * `deriveProgramAddress` is the injected PDA deriver, `unknown` for the same reason
 * `hasher` is: a caller can pass anything, and the rule that needs it refuses a
 * non-function by name (R44) rather than calling it.
 */
export type DeploymentContext = ProgramContext & {
  readonly deployment: RegistryEntry;
  readonly deriveProgramAddress: unknown;
};
