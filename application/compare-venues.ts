/**
 * Runs one position across every comparable venue in the catalogue.
 *
 * ## Why the reference is a run, not a snapshot
 *
 * The card already ran the position on one pool, and its numbers are on screen
 * above the panel. Re-running it here would be a second computation of the same
 * thing, and the two could disagree after an engine change — the panel would then
 * contradict the card it sits under. So the caller passes the reference arm it
 * already has, and this function only runs the *other* venues.
 *
 * ## Why every venue is attempted and refusals are kept
 *
 * A comparison that dropped incomparable venues would render as "2 venues
 * compared" when the catalogue holds 3, and a reader would have no way to know a
 * third existed. Refusals are therefore first-class: they carry the reason, and the
 * panel prints it.
 *
 * ## Why the same parameters are passed unchanged, except the fee tier
 *
 * `size`, `widthPct`, `lookbackDays`, `model`, `includeCosts` and the gas price are
 * passed through exactly. The fee tier is **not**: each venue charges its own, and
 * forcing one venue's tier onto another would erase the largest real difference
 * between them. The tier is resolved per venue the way the product resolves it
 * everywhere else — the recorded tier, then the venue-typical one — and a venue
 * with neither is refused rather than given a number nobody measured.
 */
import { simulate } from "../core/engine/simulate.js";
import { requireRun } from "../core/engine/gate/require-run.js";
import { comparability, parsePair, pairComparability } from "../core/engine/venues/comparability.js";
import { decomposeFee } from "../core/engine/venues/fee-decomposition.js";
import { shareOfPool } from "../core/engine/fees/share-of-pool.js";
import { typicalTier } from "../core/fee/typical-tier.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { RunGate } from "../core/types/authorization.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { Snapshot } from "../core/types/snapshot.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";
import type { VenueComparison, VenueRun, VenueRefusal } from "../core/types/venue-comparison.js";
import type { VenueArmFee } from "../core/engine/venues/fee-decomposition.js";

/** The arm the card already produced, which every other venue is measured against. */
export type ReferenceArm = {
  readonly snapshot: Snapshot;
  readonly output: SimulateOutput;
  readonly params: SimParams;
};

export type CompareVenuesRequest = {
  readonly reference: ReferenceArm;
  /** Every snapshot in the catalogue, including the reference's own pool. */
  readonly catalogue: readonly Snapshot[];
  readonly config: AmbangConfig;
  /** Injected so the engine never reads the clock. */
  readonly now: string;
  /**
   * The gate the reference run was issued under.
   *
   * The panel's own arms are candidate venues of the *same* position, so they inherit
   * the reference's authorization rather than obtaining a second one: there is one
   * decision about whether this position may be simulated, and the comparison is a
   * different view of it. `trySimulate` calls `requireRun` on every candidate, so a
   * refused gate cannot reach the engine through this panel either.
   */
  readonly gate: RunGate;
};

/**
 * A compared venue plus the arm needed to decompose its fee.
 *
 * The arm is carried alongside rather than rebuilt later: rebuilding it would mean
 * a second `simulate` call per venue, and the panel would then be decomposing a
 * different run from the one it printed.
 */
type ComparedArm = {
  readonly run: VenueRun;
  readonly arm: VenueArmFee;
};

export function compareVenues(request: CompareVenuesRequest): VenueComparison {
  // The precondition, before the catalogue is walked. A refused gate means the
  // reference arm was never authorised, so comparing venues against it would build a
  // panel of numbers that no classification covers.
  requireRun(request.gate);

  const referencePair = parsePair(request.reference.snapshot.pool.name);
  const referenceEntry = request.reference.output.entryPrice;
  const referenceTier = request.reference.params.feeTier;

  const candidates = request.catalogue
    .filter((snapshot) => snapshot.pool.address !== request.reference.snapshot.pool.address)
    .map((snapshot) => candidateRun(snapshot, request, referencePair, referenceEntry));

  const compared = candidates.filter((entry) => entry.run.kind === "compared");
  const first = compared[0];

  return {
    reference: referenceRun(request.reference),
    others: candidates.map((entry) => entry.run),
    decomposition:
      first === undefined
        ? null
        : decomposeFee(
            armOf(request.reference.snapshot, request.reference.output, referenceTier),
            first.arm,
          ),
    comparedCount: compared.length,
    refusedCount: candidates.length - compared.length,
  };
}

/** The card's own run, described the same way as every other arm. */
function referenceRun(arm: ReferenceArm): VenueRun {
  return comparedRun(arm.snapshot, arm.output, arm.params.feeTier);
}

/**
 * One venue, run or refused.
 *
 * ## Why the pair is checked before anything is run
 *
 * The pair is a property of the pool's name, so it can be settled without the
 * engine. Checking it first means a pool trading a different market is refused for
 * **that** reason rather than for whatever else happened to be missing — measured on
 * the committed data, PancakeSwap trades USDT/USDC and has no configured fee tier,
 * and reporting "no fee tier" would hide the far more important fact that it is a
 * different market entirely.
 */
function candidateRun(
  snapshot: Snapshot,
  request: CompareVenuesRequest,
  referencePair: ReturnType<typeof parsePair>,
  referenceEntry: number,
): ComparedArm {
  const candidatePair = parsePair(snapshot.pool.name);
  const pairRefusal = pairComparability(referencePair, candidatePair);
  if (pairRefusal !== null) return { run: refused(snapshot, pairRefusal), arm: emptyArm() };

  const tier = typicalTier(snapshot.pool.dex, request.config.feeTier);
  if (tier === null) return { run: refused(snapshot, "no-fee-tier"), arm: emptyArm() };

  const output = trySimulate(snapshot, request, tier.value);
  if (output === null) return { run: refused(snapshot, "no-run"), arm: emptyArm() };

  const refusal = comparability({
    referencePair,
    candidatePair,
    referenceEntryPrice: referenceEntry,
    candidateEntryPrice: output.entryPrice,
    widthPct: request.reference.params.widthPct,
  });
  if (refusal !== null) return { run: refused(snapshot, refusal), arm: emptyArm() };

  return {
    run: comparedRun(snapshot, output, tier.value),
    arm: armOf(snapshot, output, tier.value),
  };
}

/**
 * The engine, with a refusal instead of a throw.
 *
 * A window longer than the series is an ordinary state — the catalogue holds pools
 * with 217 and 513 daily candles — and it must not take the whole panel down.
 *
 * ## Why `requireRun` is outside the `try`
 *
 * A refused gate must not be reported as `no-run`. `no-run` says "the engine could not
 * measure this window", which is a finding about the data; a refusal says "nobody
 * authorised this pool", which is a finding about the evidence. Collapsing the second
 * into the first would let a panel show a row of plausible refusals for a pool whose
 * gate had refused, and the reader would never learn why. So the check sits before the
 * `try` and its throw propagates to the caller.
 */
function trySimulate(
  snapshot: Snapshot,
  request: CompareVenuesRequest,
  feeTier: number,
): SimulateOutput | null {
  requireRun(request.gate);

  try {
    return simulate({
      pool: snapshot.pool,
      candles: snapshot.series.day,
      params: { ...request.reference.params, feeTier },
      config: request.config,
      now: request.now,
      resultId: `${snapshot.pool.address}-venue-comparison`,
    });
  } catch {
    return null;
  }
}

function comparedRun(snapshot: Snapshot, output: SimulateOutput, feeTier: number): VenueRun {
  return {
    kind: "compared",
    dex: snapshot.pool.dex,
    poolName: snapshot.pool.name,
    poolAddress: snapshot.pool.address,
    date: snapshot.fetchedAt.slice(0, 10),
    snapshotHash: snapshot.canonicalHash,
    entryPrice: output.entryPrice,
    spot: output.spot,
    feeTier,
    share: shareOfPool(output.summary.sizeUsd, Number(snapshot.pool.reserveInUsd)),
    timeInRange: output.summary.timeInRange,
    exitCount: output.summary.exitCount,
    feeMid: output.summary.fee.mid,
    netUsd: output.summary.netUsd,
    healthTotal: output.health.total,
    healthMax: output.health.max,
  };
}

function refused(snapshot: Snapshot, reason: VenueRefusal): VenueRun {
  return {
    kind: "refused",
    dex: snapshot.pool.dex,
    poolName: snapshot.pool.name,
    poolAddress: snapshot.pool.address,
    date: snapshot.fetchedAt.slice(0, 10),
    reason,
  };
}

/** The arm behind one compared run. */
function armOf(snapshot: Snapshot, output: SimulateOutput, feeTier: number): VenueArmFee {
  return {
    feeTier,
    share: shareOfPool(output.summary.sizeUsd, Number(snapshot.pool.reserveInUsd)),
    feeMid: output.summary.fee.mid,
    candles: snapshot.series.day.slice(-output.summary.daysSimulated),
    bounds: output.bounds,
  };
}

/**
 * A placeholder for a refused venue, which is never decomposed.
 *
 * Every field is zero and `decomposeFee` returns `null` for any arm with a
 * non-positive term, so a placeholder can never contribute a factor. It exists so
 * the candidate list has one shape rather than two, and so a caller cannot read a
 * decomposition for a venue that was refused.
 */
function emptyArm(): VenueArmFee {
  return {
    feeTier: 0,
    share: 0,
    feeMid: 0,
    candles: [],
    bounds: { lower: 1, upper: 1 },
  };
}
