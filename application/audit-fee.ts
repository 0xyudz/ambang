/**
 * Comparing the model's fee for one day against the tape's.
 *
 * ## Why the band is passed in rather than recomputed
 *
 * The card's fee comes from `fractionInRange` evaluated against `output.bounds` — the
 * band centred on the **entry** price of the run's window. An audit that rebuilt the
 * band from the tape's own opening price would describe a different position and the
 * gap would compare two ranges. So the caller hands over the exact `Bounds` the
 * engine used, and both fees describe one position.
 *
 * That also means the entry price is not an input. It is already inside `bounds`, and
 * taking it separately would create a second place for it to disagree.
 *
 * ## Why this is one day and not the whole window
 *
 * The tape endpoint serves 300 trades per page and one Orca day needs more pages
 * than a run's quota allows, so a whole 30- or 90-day window of trades is out of
 * reach. One day is affordable, and one day is enough: the model charges
 * `fractionInRange` from a single **close**, so a day is the natural unit of the
 * question "did the model see the volume that was actually there?".
 *
 * ## Why a missing tape is a value, not an error
 *
 * Most pools and most days have no recorded tape, and that is the normal state
 * rather than a failure. The outcome is a discriminated union so the panel can say
 * *why* it has nothing — no tape, or a tape with no volume in this band — instead
 * of rendering an empty section that looks like a measurement of zero.
 */
import { computeDailyFee } from "../core/engine/fees/daily-fee.js";
import { feeGap } from "../core/engine/fees/fee-gap.js";
import { measuredFee } from "../core/engine/fees/measured-fee.js";
import { fractionInRange } from "../core/engine/range/fraction-in-range.js";
import type { Bounds } from "../core/engine/range/bounds.js";
import type { Candle } from "../core/types/candle.js";
import type { FeeAudit, FeeAuditOutcome } from "../core/types/fee-audit.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { Tape } from "../core/types/tape.js";

export type FeeAuditRequest = {
  /** The recorded tape for one day, or `null` when none exists. */
  readonly tape: Tape | null;
  /** The band the engine actually used. The two fees must describe one position. */
  readonly bounds: Bounds;
  readonly params: SimParams;
  /** The pool's TVL, so the position's share can be derived. */
  readonly tvlUsd: number;
};

/**
 * Runs the comparison for the position's own band.
 *
 * The model's fraction in range is the overlap of the day's candle span with the
 * band, which is the model's own rule — see `estimateForDay`.
 *
 * ## Why a band with no volume in it is a measurement of zero, not an absence
 *
 * A tape that recorded volume but has no bucket inside the band is saying something
 * definite: nothing traded there. That is a measured `$0.00`, and it is the honest
 * answer for a position whose range the price left weeks ago. Reporting it as "no
 * evidence" would blur the one case the product most needs to state plainly.
 *
 * `no-volume-in-band` is therefore reserved for the case where the band is
 * **narrower than a single bucket**, because then the tape genuinely cannot resolve
 * whether anything traded inside it.
 */
export function auditFee(request: FeeAuditRequest): FeeAuditOutcome {
  if (request.tape === null) return { kind: "unavailable", reason: "no-tape" };

  const share = positionShare(request.params.size, request.tvlUsd);
  if (share === null) return { kind: "unavailable", reason: "no-share" };

  const measured = measuredFee({
    tape: request.tape,
    lower: request.bounds.lower,
    upper: request.bounds.upper,
    share,
    feeTier: request.params.feeTier,
  });
  if (measured === null) return { kind: "unavailable", reason: "no-volume-in-band" };
  if (measured.volumeInBandUsd === 0 && narrowerThanBucket(request)) {
    return { kind: "unavailable", reason: "no-volume-in-band" };
  }

  return {
    kind: "audit",
    gap: feeGap({ estimatedUsd: estimateForDay(request, share), measured }),
    measured,
    lower: request.bounds.lower,
    upper: request.bounds.upper,
    day: request.tape.date,
  } satisfies FeeAudit;
}

/**
 * Whether the band is too narrow for the tape to resolve.
 *
 * One bucket is `bucketPrice` wide. A band narrower than that can fall between two
 * buckets and be counted as empty however much traded inside it, so a zero there is
 * a limit of the recording rather than a fact about the band.
 */
function narrowerThanBucket(request: FeeAuditRequest): boolean {
  const tape = request.tape;
  if (tape === null) return false;

  return request.bounds.upper - request.bounds.lower < tape.histogram.bucketPrice;
}

/**
 * The position's share of the pool, or `null` when the TVL cannot support one.
 *
 * `share = size / (tvl + size)`, the same definition the engine uses, so the two
 * fees attribute the same fraction of the tape's volume to the position.
 */
function positionShare(size: number, tvlUsd: number): number | null {
  if (!Number.isFinite(tvlUsd) || tvlUsd <= 0 || !Number.isFinite(size) || size <= 0) return null;

  const share = size / (tvlUsd + size);
  return Number.isFinite(share) && share > 0 && share <= 1 ? share : null;
}

/**
 * What the daily model charged for this day.
 *
 * The model's own formula, not an approximation of it: `volume * tier * share *
 * fractionInRange`, where `fractionInRange` is the overlap of the candle's
 * high–low span with the band (see `core/engine/range/fraction-in-range.ts`). The
 * tape carries the day's OHLC, so the candle can be rebuilt exactly and the
 * estimate is the number the card would have charged for this day.
 *
 * Reimplementing the fraction here — as a 0/1 close test, say — would audit a
 * model nobody ships and would make the comparison meaningless.
 */
function estimateForDay(request: FeeAuditRequest, share: number): number {
  const tape = request.tape;
  if (tape === null) return 0;

  const { open, high, low, close, volumeUsd } = tape.candle;
  const candle: Candle = [Date.parse(`${tape.date}T00:00:00Z`) / 1000, open, high, low, close, volumeUsd];

  return computeDailyFee({
    volumeUsd,
    feeTier: request.params.feeTier,
    share,
    fractionInRange: fractionInRange(candle, request.bounds),
  });
}
