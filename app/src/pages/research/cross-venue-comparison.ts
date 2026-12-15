/**
 * Comparing one metric across every side, and proving the sides hold the same tokens.
 *
 * ## Why the verdict belongs to the metric row and not to a cell
 *
 * The table is metrics down the side and pools across the top. "Is this metric
 * comparable?" is a question about the whole row — it is answered by looking at every
 * pool's reading of it — while a cell can only say what *that* pool reported. So the
 * verdict is computed once per metric across all sides, and a cell renders its own
 * observed value or a dash. Putting a verdict in a cell would make one pool's row
 * disagree with another's about whether the same measurement is comparable.
 *
 * ## Why identity is checked before anything else
 *
 * Two pools can both display `SOL / USDC` while one holds a wrapped or bridged token. A
 * ticker is a display string, so matching tickers are not evidence of matching assets, and
 * every figure under an unverified identity is a figure about a different thing. So
 * identity is decided once, from recorded mints, and an unverified pair marks every metric
 * `unverified-identity` rather than quietly comparing them.
 *
 * ## Why a dimension is compared in three outcomes and not two
 *
 * The earlier version asked `agreeOn(...)` and got back `null` for *two* different
 * situations: the values genuinely differ, and one of the values is missing. Collapsing
 * them meant a metric whose window was simply unrecorded on both sides was reported as
 * `The pools observe different windows (unspecified vs unspecified)` — a disagreement
 * asserted between two absences.
 *
 * That rule now lives in `cross-venue-dimension.ts`, where each dimension resolves to
 * `AGREE`, `DISAGREE` or `UNKNOWN` and two nulls can never be `AGREE`. This module keeps
 * the row-level questions — identity, availability, coverage — and calls the dimension
 * rule for unit and window.
 *
 * ## Why the comparison is a pure function
 *
 * These checks are the product rule, and a rule worth asserting should not need a
 * component or a network stub to exercise. This module therefore takes observed readings
 * and an identity verdict and returns findings.
 */
import { METRIC_LABELS } from "./cross-venue-metric-keys.js";
import { compareUnits, compareWindows } from "./cross-venue-dimension.js";
import type { ComparableMetric } from "./cross-venue-comparability.js";
import type { MetricKey } from "./cross-venue-metric-keys.js";
import type { ObservedMetric } from "./cross-venue-metric-shape.js";

/** One pool's two token mints, as recorded in `data/tokens.json` or read live from a record. */
export type RecordedPair = {
  readonly baseMint: string;
  readonly quoteMint: string;
};

/**
 * The mints each pool can prove, keyed by pool address.
 *
 * Two sources feed this map and both are provider statements rather than on-chain captures: the
 * committed `data/tokens.json` written by the recording step, and a live market record's own
 * `baseToken.address`/`quoteToken.address`. A committed entry wins where both exist, because it is
 * what an earlier verification ran against — rewriting it from a fresh read would make two
 * comparisons of the same pool disagree about what was verified.
 */
export type PoolMints = ReadonlyMap<string, RecordedPair>;

/** Whether the pools in a comparison hold the same two tokens, and why. */
export type IdentityVerdict = {
  readonly verified: boolean;
  /** Never empty: an unverified verdict has to name what is missing. */
  readonly reason: string;
};

/** Whether two recorded pairs hold the same two mints, in either order. */
function samePair(left: RecordedPair, right: RecordedPair): boolean {
  return (
    (left.baseMint === right.baseMint && left.quoteMint === right.quoteMint) ||
    (left.baseMint === right.quoteMint && left.quoteMint === right.baseMint)
  );
}

/**
 * Whether the matched pools can be proven to hold the same token pair.
 *
 * Three separate failures produce three different sentences, because they call for three
 * different responses: one pool is not a comparison at all, a pool with no known mints is a gap
 * in what could be read, and different mints under one ticker is a finding about the tokens
 * themselves.
 *
 * ## Why the first sentence no longer says "committed"
 *
 * A side can now come from a live market record, so a single matching pool is not necessarily a
 * catalogue gap — it may be a live pool whose pair only one venue carries. The sentence names the
 * fact that matters (there is nothing to compare against) rather than a source that may not be
 * the reason.
 */
export function verifyIdentity(
  poolAddresses: readonly string[],
  mints: PoolMints,
): IdentityVerdict {
  if (poolAddresses.length < 2) {
    return {
      verified: false,
      reason:
        "Only one pool matches this pair, so there is nothing to compare it with. Cross-venue comparison needs at least two pools.",
    };
  }

  const recorded = poolAddresses.map((pool) => mints.get(pool) ?? null);

  if (recorded.some((entry) => entry === null)) {
    return {
      verified: false,
      reason:
        "At least one pool has no known token mints, so its tokens cannot be proven identical to the others. A matching ticker is not proof of matching identity.",
    };
  }

  const first = recorded[0]!;
  if (!recorded.every((entry) => entry !== null && samePair(entry, first))) {
    return {
      verified: false,
      reason:
        "The pools that match this ticker report different token mints, so they hold different assets. A comparison would be between different tokens.",
    };
  }

  return {
    verified: true,
    reason: "Every pool reports the same two token mints, so the pair is verified by address.",
  };
}

/** The readings of one metric, one per side, plus the identity they are compared under. */
export type MetricReadings = {
  readonly key: MetricKey;
  readonly readings: readonly ObservedMetric[];
  readonly identity: IdentityVerdict;
};

/** The verdict for a metric no side reports, or only one side does. */
function insufficient(key: MetricKey, present: number, total: number): ComparableMetric {
  const label = METRIC_LABELS[key];
  return {
    label,
    comparability: "insufficient-data",
    reason:
      present === 0
        ? `Neither pool reports ${label.toLowerCase()}.`
        : `Only ${present} of ${total} pools report ${label.toLowerCase()}, so there is nothing to compare.`,
    value: null,
  };
}

/** The verdict when every pool reports the metric in the same unit over the same window. */
function agreeing(key: MetricKey, present: number, total: number): ComparableMetric {
  const label = METRIC_LABELS[key];

  if (present < total) {
    return {
      label,
      comparability: "partial",
      reason: `Comparable across the ${present} of ${total} pools that report it; the others do not.`,
      value: null,
    };
  }

  return {
    label,
    comparability: "comparable",
    reason: "Every pool reports this metric in the same unit over the same window.",
    value: null,
  };
}

/**
 * Compare one metric across every side.
 *
 * The checks run in the order a reader would apply them:
 *
 *   1. Identity — if the sides cannot be proven to hold the same tokens, nothing below
 *      matters.
 *   2. Availability — at least two sides must carry the metric, or there is no comparison.
 *   3. Units — a percent fee and a USD fee are not one measurement.
 *   4. Window — a 24h volume is not a lifetime volume; a dimension the metric declares not
 *      applicable is excluded, and one the evidence cannot decide is reported as
 *      insufficient rather than as a disagreement.
 *   5. Coverage — comparable across the sides that report it is `partial` when some side
 *      does not, and `comparable` only when every side does.
 */
export function compareAcrossSides({ key, readings, identity }: MetricReadings): ComparableMetric {
  if (!identity.verified) {
    return {
      label: METRIC_LABELS[key],
      comparability: "unverified-identity",
      reason: identity.reason,
      value: null,
    };
  }

  const present = readings.filter((reading) => reading.present);
  if (present.length < 2) return insufficient(key, present.length, readings.length);

  return (
    compareUnits(key, present) ??
    compareWindows(key, present) ??
    agreeing(key, present.length, readings.length)
  );
}
