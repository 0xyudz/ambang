/**
 * R36's freshness policy: the schema-validated document a deployment must supply, and the
 * clock-skew allowance that makes "from the future" a named refusal rather than a silent pass.
 *
 * ## The gap this closes
 *
 * R36 read a single value — `registry.maxEvidenceAgeDays["pool-selector"]` — and refused with
 * `evidence-age-limit-unset` when it was not a positive integer. Two things were wrong with
 * that, and they are different problems:
 *
 *   1. **It is one number for two lifecycles.** A pool's account state goes stale because the
 *      market moves; a program deployment does not. The rule worked around this by *not aging*
 *      `program-deployment` at all, which meant the only bound on a program observation was the
 *      digest comparison in R35. That is a bound on *identity*, not on *currency*, and the
 *      contract's requirement 4 ("define freshness behavior for pool state and program
 *      deployment evidence separately") asks for both.
 *   2. **It has no clock-skew allowance.** R03 refuses `asOf < observedAt`, so an artifact
 *      timestamped one millisecond in the future is a category error rather than a future
 *      observation. But there was no *allowance* either: a capture whose clock ran slightly
 *      fast would refuse at R03 forever, and the operator's only remedy was to recapture. The
 *      contract asks for an explicit allowance, and an explicit allowance has to be a number
 *      somebody chose, not one this module invents.
 *
 * ## Why this module does not choose the day values
 *
 * The mandate is explicit that inventing `365`, `36500` or `90` to obtain a GRANT is a defect,
 * not a fix. So this module validates the *shape* of a policy and computes what a candidate
 * value would do to the repository's own committed evidence; it does not supply a default.
 * A deployment with no policy still refuses at R36, by name, which is the correct fail-closed
 * state — and, importantly, it refuses only the *verified execution* path. CoinGecko research
 * never consults this module, because research never asks whether evidence is fresh enough to
 * authorise a run.
 *
 * ## The shape, and why it is versioned
 *
 *     {
 *       "schema": "ambang/freshness-policy/v1",
 *       "maxAgeDays": { "pool-selector": <positive int>, "program-deployment": <positive int> },
 *       "maxClockSkewSeconds": <non-negative int>
 *     }
 *
 * The schema tag is present so a policy written against a future contract is refused as
 * *unsupported* rather than silently misread. `maxClockSkewSeconds` is separate from the ages
 * because it bounds a different thing: the ages bound how old evidence may be, and the skew
 * bounds how far in the future it may be. A single number cannot express both.
 *
 * `maxAgeDays` requires **both** kinds. A policy that named only `pool-selector` would leave
 * program evidence unbounded by age, which is exactly the hole this module exists to close, so
 * a partial policy is a malformed policy rather than a permissive one.
 */
import { isRecord, unknownKeyOf } from "./guards.js";

/** The only freshness-policy schema this contract reads. */
export const FRESHNESS_POLICY_SCHEMA = "ambang/freshness-policy/v1";

/** The evidence kinds that must each carry a limit. Both, or the policy is partial. */
export const FRESHNESS_KINDS = ["pool-selector", "program-deployment"] as const;

export type FreshnessKind = (typeof FRESHNESS_KINDS)[number];

/** Every key the policy may carry. */
export const FRESHNESS_POLICY_KEYS = ["schema", "maxAgeDays", "maxClockSkewSeconds"] as const;

/** A policy that passed every check. */
export type FreshnessPolicy = {
  readonly maxAgeDays: Readonly<Record<FreshnessKind, number>>;
  readonly maxClockSkewSeconds: number;
};

/** The policy, or the sentence saying why this is not one. */
export type FreshnessPolicyOutcome =
  | { readonly ok: true; readonly policy: FreshnessPolicy }
  | { readonly ok: false; readonly reason: string };

/**
 * Parses a freshness policy.
 *
 * Strict in the same way the manifest and revocation parsers are strict: an unknown key is a
 * refusal, because a field this contract does not read is a field an operator believed was
 * doing something. The dangerous spelling is `{"maxAgeDays": {"pool-selector": 30}}` with no
 * `program-deployment` — an operator who wrote that believes program evidence is now bounded,
 * and it is not.
 */
export function freshnessPolicyOf(raw: unknown): FreshnessPolicyOutcome {
  if (!isRecord(raw)) return no("freshness-policy-malformed");
  if (raw.schema !== FRESHNESS_POLICY_SCHEMA) return no("freshness-policy-schema-unsupported");

  const unknownKey = unknownKeyOf(raw, FRESHNESS_POLICY_KEYS);
  if (unknownKey !== null) return no(`freshness-policy-unknown-key:${unknownKey}`);

  const ages = agesOf(raw.maxAgeDays);
  if (!ages.ok) return ages;

  const skew = skewOf(raw.maxClockSkewSeconds);
  if (!skew.ok) return skew;

  return { ok: true, policy: { maxAgeDays: ages.ages, maxClockSkewSeconds: skew.value } };
}

/**
 * Both kinds, each a positive integer number of days.
 *
 * `> 0` and not `>= 0`: a zero-day limit would refuse every observation including one captured
 * this instant, because `asOf >= observedAt + 0` is true the moment the capture completes. A
 * deployment that wants "no age limit" cannot say so here; that is a policy decision the
 * contract does not offer, because an unbounded limit is not a freshness policy.
 */
function agesOf(
  raw: unknown,
): { readonly ok: true; readonly ages: Readonly<Record<FreshnessKind, number>> } | { readonly ok: false; readonly reason: string } {
  if (!isRecord(raw)) return no("freshness-max-age-malformed");

  const unknownKey = unknownKeyOf(raw, FRESHNESS_KINDS);
  if (unknownKey !== null) return no(`freshness-max-age-unknown-kind:${unknownKey}`);

  for (const kind of FRESHNESS_KINDS) {
    if (!isPositiveInteger(raw[kind])) return no(`freshness-max-age-missing-or-invalid:${kind}`);
  }

  return {
    ok: true,
    ages: { "pool-selector": raw["pool-selector"] as number, "program-deployment": raw["program-deployment"] as number },
  };
}

/**
 * The skew allowance, which may legitimately be zero.
 *
 * Zero is a real choice: a deployment that trusts its capture clocks exactly wants no allowance.
 * `>= 0` rather than `> 0` because of that, and it is the one place in this module where zero is
 * a value rather than a mistake.
 */
function skewOf(raw: unknown): { readonly ok: true; readonly value: number } | { readonly ok: false; readonly reason: string } {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0) {
    return no("freshness-clock-skew-missing-or-invalid");
  }

  return { ok: true, value: raw };
}

/** Positive integer, as a type guard so the callers above do not each repeat the test. */
function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * Whether an observation is too far in the future to be believable.
 *
 * ## Why this is a separate question from R03
 *
 * R03 refuses `asOf < observedAt`, which is "you are asking me to judge evidence from the
 * future". That is a category error by the *caller*. This asks something else: is the artifact's
 * own timestamp ahead of the clock by more than the deployment allows? A capture whose host
 * clock ran two seconds fast is not an attack and not a caller error; a capture dated six months
 * ahead is a record that cannot be trusted to be inside any age limit, because its age would be
 * negative.
 *
 * Negative ages are the reason this must exist rather than being folded into the age check: an
 * artifact dated in the future has `asOf - observedAt < 0`, which is *inside* every positive
 * limit. Without a skew bound, a future-dated artifact passes R36 trivially and forever.
 */
export function skewExceeded(
  policy: FreshnessPolicy,
  asOf: unknown,
  observedAt: unknown,
): { readonly exceeded: true; readonly aheadSeconds: number } | { readonly exceeded: false } {
  const now = Date.parse(String(asOf));
  const then = Date.parse(String(observedAt));
  if (!Number.isFinite(now) || !Number.isFinite(then)) return { exceeded: false };

  const aheadSeconds = (then - now) / 1000;

  return aheadSeconds > policy.maxClockSkewSeconds ? { exceeded: true, aheadSeconds } : { exceeded: false };
}

/**
 * Whether the observation is older than its kind's limit.
 *
 * Half-open at the boundary, matching R38's existing convention: `age >= limit` is expired. The
 * comparison is in milliseconds so a limit expressed in days cannot lose a day to rounding.
 */
export function ageExceeded(
  policy: FreshnessPolicy,
  kind: FreshnessKind,
  asOf: unknown,
  observedAt: unknown,
): boolean {
  const now = Date.parse(String(asOf));
  const then = Date.parse(String(observedAt));
  if (!Number.isFinite(now) || !Number.isFinite(then)) return false;

  return now >= then + policy.maxAgeDays[kind] * 24 * 60 * 60 * 1000;
}

/**
 * What a candidate policy would do to a set of observed ages, in days.
 *
 * Exported so the operator decision can be made against measurement rather than intuition. The
 * caller supplies the ages it actually observed — this module does not read the repository, so
 * it cannot quietly compute a recommendation from data it was not given.
 *
 * The output is deliberately plain: how many observations each candidate would authorise. It is
 * not a recommendation, and it does not rank candidates, because the right limit is a statement
 * about how fast a pool's state stops being true, and only the operator can make that claim.
 */
export function candidateEffect(
  agesInDays: readonly number[],
  candidates: readonly number[],
): readonly { readonly days: number; readonly authorised: number; readonly refused: number }[] {
  return candidates.map((days) => {
    const authorised = agesInDays.filter((age) => age < days).length;

    return { days, authorised, refused: agesInDays.length - authorised };
  });
}

function no(reason: string): { readonly ok: false; readonly reason: string } {
  return { ok: false, reason };
}
