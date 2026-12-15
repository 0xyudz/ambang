/**
 * Where the server finds the committed data directory.
 *
 * ## Why this is not `process.cwd()` inline in the route
 *
 * `api/*.ts` is excluded from `tsconfig`, so anything written there is the one
 * part of the product with no type check and no test. Resolving a path is a
 * decision with a fallback and a refusal, which is exactly the kind of thing that
 * belongs on the typechecked side. The route therefore passes two values and
 * nothing else.
 *
 * ## Why an environment variable is honoured at all
 *
 * `data/` sits at the project root in this repository, and the deployed function
 * may run with a different working directory or bundle a copy of the directory
 * somewhere else. `AMBANG_DATA_DIR` is the one knob an operator needs, and its
 * absence falls back to `<cwd>/data`, which is correct for the repository and for
 * the default Vercel Node layout.
 *
 * ## Why a missing directory is not checked here
 *
 * It must not be. `readRegistrySource` turns a missing directory into an empty
 * store, and `classify` refuses with R01 — a named refusal a screen can render.
 * A check here would replace that rule id with a configuration error and lose the
 * traceability the rule exists to provide.
 */

import { join } from "node:path";

import type { FreshnessPolicy } from "../../core/registry/freshness-policy.js";

/** The variables this boundary reads. Nothing else is consulted. */
export type SimulationEnvVars = {
  readonly AMBANG_DATA_DIR?: string | undefined;
  /**
   * The approved pool-account freshness limit, in whole days.
   *
   * This is **deployment policy**, not evidence: the number is an operator
   * decision that Phase 3.12 §5.6 deliberately leaves unratified. It is read here
   * so an operator can supply the approved value at deploy time without the
   * repository committing a number nobody approved.
   *
   * Absent, blank, or whitespace-only means "no policy supplied", and R36 refuses
   * every pool — the fail-closed outcome. A value that is present but not a
   * positive integer is a configuration error rather than a silent fall-back,
   * because "ignored because it was misspelled" and "absent" must not take the
   * same path.
   */
  readonly AMBANG_MAX_EVIDENCE_AGE_DAYS?: string | undefined;
  /**
   * The approved program-deployment freshness limit, in whole days.
   *
   * R36 ages program evidence too, because R35's digest comparison bounds *identity* and not
   * *currency*: bytes that still hash to the recorded digest can be arbitrarily old. A policy
   * naming only the pool kind leaves this unbounded, so it is required alongside the pool
   * limit — see `resolveFreshnessPolicy`.
   */
  readonly AMBANG_PROGRAM_EVIDENCE_AGE_DAYS?: string | undefined;
  /**
   * The clock-skew allowance, in whole seconds.
   *
   * Bounds evidence dated in the *future*. Zero is a valid choice here, unlike a zero day
   * limit, because the two bound opposite directions: a future-dated artifact has a negative
   * age and would otherwise pass every positive limit forever.
   */
  readonly AMBANG_CLOCK_SKEW_SECONDS?: string | undefined;
};

/**
 * The data directory, from the environment or the working directory.
 *
 * A blank or whitespace-only value is treated as unset rather than as a path, so
 * a variable that exists but was left empty in a dashboard does not produce a
 * directory named `" "`.
 */
export function resolveDataDir(env: SimulationEnvVars, cwd: string): string {
  const configured = env.AMBANG_DATA_DIR;

  if (typeof configured === "string") {
    const trimmed = configured.trim();
    if (trimmed !== "") return trimmed;
  }

  return join(cwd, "data");
}

/** The parsed freshness policy: a validated document, or `null` for "none supplied". */
export type FreshnessDaysOutcome =
  | { readonly ok: true; readonly policy: FreshnessPolicy | null }
  | { readonly ok: false; readonly reason: string };

/**
 * Parses the approved freshness policy from three deployment variables.
 *
 * ## Why three variables and not one
 *
 * R36 now ages **both** evidence kinds from a schema-validated policy document, and bounds
 * clock skew separately. One `AMBANG_MAX_EVIDENCE_AGE_DAYS` cannot express that: it names one
 * day count, and writing it into `maxEvidenceAgeDays["pool-selector"]` is exactly the defect
 * this phase fixed — the merge succeeded and R36 refused every pool anyway, because it reads
 * `freshnessPolicy` and not the old map.
 *
 * So the operator supplies the whole policy: a limit for each kind, and a skew allowance.
 *
 * ## Why a partial policy is a configuration error and not a smaller policy
 *
 * If the operator set only the pool limit, this module could invent a program limit or leave
 * it out. Inventing one is forbidden (the value is an operator decision), and leaving it out
 * makes the policy malformed at R36 — where the refusal says "the policy is malformed" rather
 * than "you did not set `AMBANG_PROGRAM_EVIDENCE_AGE_DAYS`". The second sentence is the one
 * that tells an operator what to do, so it is the one produced here.
 *
 * ## Why "none supplied" is still a distinct outcome
 *
 * All three absent is the honest fail-closed state: R36 refuses every pool by name. That is
 * different from a typo, which must not read as "absent" — a limit the operator believed was
 * active would be silently off.
 */
export function resolveFreshnessPolicy(input: {
  readonly poolSelectorDays: unknown;
  readonly programDeploymentDays: unknown;
  readonly clockSkewSeconds: unknown;
}): FreshnessDaysOutcome {
  const pool = resolveFreshnessDays(input.poolSelectorDays, "AMBANG_MAX_EVIDENCE_AGE_DAYS");
  if (!pool.ok) return pool;
  const program = resolveFreshnessDays(input.programDeploymentDays, "AMBANG_PROGRAM_EVIDENCE_AGE_DAYS");
  if (!program.ok) return program;
  const skew = resolveClockSkew(input.clockSkewSeconds);
  if (!skew.ok) return skew;

  const supplied = [pool.days, program.days, skew.seconds].filter((value) => value !== null).length;
  if (supplied === 0) return { ok: true, policy: null };

  const missing = missingFreshnessVariable(pool.days, program.days, skew.seconds);
  if (missing !== null) {
    return {
      ok: false,
      reason:
        `the freshness policy is partial: ${missing} is not set. R36 requires a limit for both ` +
        `evidence kinds and a clock-skew allowance, because a policy naming one kind leaves the ` +
        `other unbounded. Set all three or none.`,
    };
  }

  return {
    ok: true,
    policy: {
      maxAgeDays: {
        "pool-selector": pool.days as number,
        "program-deployment": program.days as number,
      },
      maxClockSkewSeconds: skew.seconds as number,
    },
  };
}

/**
 * The first unset variable, or `null` when all three are present.
 *
 * Named rather than counted so the refusal can say which one, in the order the operator reads
 * them. A count would produce "you are missing one value", which does not send anyone to a
 * specific place.
 */
function missingFreshnessVariable(
  poolDays: number | null,
  programDays: number | null,
  skewSeconds: number | null,
): string | null {
  if (poolDays === null) return "AMBANG_MAX_EVIDENCE_AGE_DAYS";
  if (programDays === null) return "AMBANG_PROGRAM_EVIDENCE_AGE_DAYS";
  if (skewSeconds === null) return "AMBANG_CLOCK_SKEW_SECONDS";

  return null;
}

/**
 * The parsed pool-account limit: a positive day count, or `null` for "none supplied".
 *
 * Kept as a named outcome rather than folded into `resolveFreshnessPolicy` because the two
 * kinds are parsed by the same rules and the same refusal sentence, and a caller that wants
 * one of them (a test, or a future policy with one kind) should not have to supply three
 * values to get it.
 */
export type FreshnessDayOutcome =
  | { readonly ok: true; readonly days: number | null }
  | { readonly ok: false; readonly reason: string };

/**
 * Parses one approved freshness limit, in whole days.
 *
 * ## Why "no value" and "a bad value" differ
 *
 * `null` (absent) is the honest fail-closed state: R36 refuses every pool until an
 * operator supplies the number. A present-but-invalid value is a mistake in the
 * deployment, and refusing it with a sentence is the only way the operator learns
 * the setting did not take. Collapsing the two would let a typo (`"30d"`, `"thirty"`,
 * `"-1"`) silently disable a limit the operator believed was active.
 *
 * `0` is rejected: a zero-day limit is not a limit, and `isPositiveInteger` in
 * `freshness-policy.ts` would refuse it anyway, so accepting it here would only move
 * the refusal from "misconfigured" to "every pool is stale".
 */
export function resolveFreshnessDays(
  raw: unknown,
  /**
   * The variable this value came from, for the refusal sentence.
   *
   * ## Why this is a parameter and not a constant
   *
   * Both evidence kinds are parsed by this function, and it used to hard-code
   * `AMBANG_MAX_EVIDENCE_AGE_DAYS` in the refusal. Measured before the fix: a typo in
   * `AMBANG_PROGRAM_EVIDENCE_AGE_DAYS` (`"30d"`) was refused with a sentence naming
   * `AMBANG_MAX_EVIDENCE_AGE_DAYS`, which the operator had set correctly. A refusal whose
   * whole purpose is to send someone to the variable they mistyped sent them to the other
   * one — the same class of defect as the old merge that wrote a field R36 no longer read.
   *
   * Defaulted so a direct caller (a test, or a future single-kind policy) keeps the
   * historical sentence without passing anything.
   */
  variable: string = "AMBANG_MAX_EVIDENCE_AGE_DAYS",
): FreshnessDayOutcome {
  if (raw === undefined || raw === null) return absent();

  if (typeof raw === "number") return fromDayCount(raw, variable);

  if (typeof raw !== "string") return invalid(String(raw), variable);

  const trimmed = raw.trim();
  if (trimmed === "") return absent();
  if (!/^\d+$/.test(trimmed)) return invalid(trimmed, variable);

  return fromDayCount(Number(trimmed), variable);
}

/**
 * The parsed clock-skew allowance: a whole second count, or `null` for "none supplied".
 *
 * ## Why zero is accepted here and rejected for a day limit
 *
 * They bound opposite directions. A zero-day age limit refuses every observation including a
 * fresh one, so it is not a limit. A zero skew allowance is a real choice: a deployment that
 * trusts its capture hosts' clocks exactly wants no allowance, and the refusal it produces
 * (evidence dated in the future) is the one it means. The asymmetry is deliberate and is the
 * same asymmetry `freshnessPolicyOf` enforces.
 *
 * A distinct type from `FreshnessDayOutcome` so the two counts cannot be confused at a call
 * site. `days` and `seconds` are both numbers, and mixing them would turn a 30-second allowance
 * into 30 days — a bound so loose it would never fire.
 */
export type ClockSkewOutcome =
  | { readonly ok: true; readonly seconds: number | null }
  | { readonly ok: false; readonly reason: string };

export function resolveClockSkew(raw: unknown): ClockSkewOutcome {
  if (raw === undefined || raw === null) return absentSkew();

  if (typeof raw === "number") return fromSecondCount(raw);

  if (typeof raw !== "string") return invalidSkew(String(raw));

  const trimmed = raw.trim();
  if (trimmed === "") return absentSkew();
  if (!/^\d+$/.test(trimmed)) return invalidSkew(trimmed);

  return fromSecondCount(Number(trimmed));
}

function absent(): FreshnessDayOutcome {
  return { ok: true, days: null };
}

function absentSkew(): ClockSkewOutcome {
  return { ok: true, seconds: null };
}

function fromDayCount(value: number, variable: string): FreshnessDayOutcome {
  return Number.isSafeInteger(value) && value > 0
    ? { ok: true, days: value }
    : invalid(String(value), variable);
}

function fromSecondCount(value: number): ClockSkewOutcome {
  return Number.isSafeInteger(value) && value >= 0 ? { ok: true, seconds: value } : invalidSkew(String(value));
}

function invalid(got: string, variable: string): FreshnessDayOutcome {
  return {
    ok: false,
    reason: `${variable} must be a positive whole number of days, got "${got}".`,
  };
}

function invalidSkew(got: string): ClockSkewOutcome {
  return {
    ok: false,
    reason: `AMBANG_CLOCK_SKEW_SECONDS must be a whole number of seconds, zero or more, got "${got}".`,
  };
}
