/**
 * The venue comparison, as sentences.
 *
 * ## The claim this copy has to get right
 *
 * The obvious reading of a fee difference is "the venue with the bigger share wins".
 * Measured on the committed data, that reading is exactly backwards: Orca's share is
 * **0.30x** Raydium's and Orca still pays **1.48x** the fee, because it sees **4.08x**
 * the in-range volume at **1.2x** the tier. Depth dilutes a position and feeds it at
 * the same time.
 *
 * So every line names its factor and none of them ranks. There is no sentence here
 * that says a venue is better, cheaper, or the one to use, and the test that pins
 * that is as important as the ones that pin the numbers.
 *
 * ## Why the ratio is stated with its factors rather than as one number
 *
 * `1.48x` on its own invites the reader to attribute it to whichever factor they
 * already believed in. `1.48x = 1.20x tier x 0.30x share x 4.08x volume` is
 * checkable: the three multiply out, and a reader who distrusts the conclusion can
 * verify the arithmetic instead of the tool.
 *
 * ## Why a refused venue gets a sentence
 *
 * PancakeSwap trades USDT/USDC while the other two trade SOL/USDC. Dropping it
 * silently would render "2 venues compared" when the catalogue holds 3, and a
 * reader would reasonably conclude the third agreed.
 */
import { labelledLine } from "./labelled-line.js";
import { formatPctPoints, formatRatio } from "./pct.js";
import { formatUsd, formatUsdCompact } from "./usd.js";
import type { VenueComparison, VenueRun, VenueRefusal } from "../types/venue-comparison.js";
import type { FeeDecomposition } from "../engine/venues/fee-decomposition.js";

/**
 * Why a venue was not compared, as one sentence.
 *
 * A record rather than a `switch`: six branches would sit close to the complexity
 * budget, and adding a reason to the union then fails to compile until it has a
 * sentence here, which is the property worth having.
 */
const REFUSAL_CLAIM: Readonly<Record<VenueRefusal, string>> = {
  "pair-unreadable": "the pool name does not name a pair, so it cannot be matched against this one",
  "pair-differs": "it trades a different pair, so the same size and width describe a different market",
  "entry-price-disagrees":
    "its window opens at a different price, so comparing the two would attribute a price move to the venue",
  "bounds-disagree": "its run produced different bounds, so the two are not the same position",
  "no-run": "the engine could not run this window on that pool",
  "no-fee-tier":
    "neither the snapshot nor the venue table records a fee tier, and an invented one would dominate the difference",
};

/** The header: how many venues were compared and how many were refused. */
export function comparisonLine(comparison: VenueComparison): string {
  const compared = comparison.comparedCount;
  const refused = comparison.refusedCount;
  const total = compared + refused;

  if (total === 0) {
    return labelledLine("Venues", "no other venue has a recorded snapshot, so there is nothing to compare");
  }

  const refusedPart =
    refused === 0
      ? "every one could be compared"
      : `${String(refused)} could not be, and each says why below`;

  return labelledLine(
    "Venues",
    `${String(compared)} of ${String(total)} other venues could be compared; ${refusedPart}`,
  );
}

/** One compared venue's figures, labelled by its venue id. */
export function venueLine(run: VenueRun): string {
  if (run.kind === "refused") {
    return labelledLine(shortDex(run.dex), `${run.poolName} not compared: ${REFUSAL_CLAIM[run.reason]}`);
  }

  const tir = run.timeInRange === null ? "not measured" : formatPctPoints(run.timeInRange * 100, 1);
  return labelledLine(
    shortDex(run.dex),
    `${formatPctPoints(run.feeTier * 100, 2)} tier, ${formatPctPoints(run.share * 100, 5)} of the pool, ` +
      `${tir} in range, ${String(run.exitCount)} exits, ${formatUsd(run.feeMid)} fee, ` +
      `${formatUsd(run.netUsd)} net`,
  );
}

/**
 * The fee difference, split into the three factors whose product is the ratio.
 *
 * Stated as a product rather than as three separate percentages, because the
 * product is the checkable claim: a reader can multiply the factors and compare
 * them against the ratio without trusting either the tool or this sentence.
 */
export function feeFactorLine(comparison: VenueComparison): string {
  if (comparison.decomposition === null) {
    return labelledLine(
      "Fee",
      "not decomposed: one of the two venues earned no fee or has no measured volume in range, " +
        "and a ratio against zero is not a factor a reader can use",
    );
  }

  return labelledLine("Fee", decompositionClaim(comparison.decomposition));
}

function decompositionClaim(factor: FeeDecomposition): string {
  const parts = [
    `${formatRatio(factor.tierFactor)} tier`,
    `${formatRatio(factor.shareFactor)} share`,
    `${formatRatio(factor.volumeFactor)} in-range volume`,
  ];

  return (
    `${formatRatio(factor.measured)} the other venue's fee, which is exactly ` +
    `${parts.join(" x ")} — the deeper pool dilutes the position and feeds it at the same time`
  );
}

/**
 * What the comparison does not settle.
 *
 * The disclosure is not decoration. Three of the four factors that decide which
 * venue a position would actually do better on are outside the snapshot: future
 * volume, future depth, and whether the range stays in range. The fourth — the fee
 * tier — is venue-typical rather than the pool's own for every Solana pool measured.
 */
export function comparisonDisclosure(): string {
  return (
    "Model: both runs use the same size, width and window, and each venue's own fee tier. " +
    "The tier is venue-typical, not this pool's, for every Solana pool measured. " +
    "Volume and depth are held at the recorded values, so this compares the venues as they were " +
    "on the snapshot date, not as they will be. No venue is ranked."
  );
}

/** The venue id as a short label, since the wire ids are long and hyphenated. */
function shortDex(dex: string | null): string {
  if (dex === null) return "Unknown";
  return dex.replace("-clmm", "").replace("-v3-solana", "").replaceAll("-", " ");
}

/** A compact TVL, used by the panel header rather than by a line. */
export function reserveLabel(snapshotReserve: string): string {
  const value = Number(snapshotReserve);
  return Number.isFinite(value) ? formatUsdCompact(value) : "—";
}
