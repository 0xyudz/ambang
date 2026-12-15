/**
 * The Pool overview section: what the venue is, before any measurement of it.
 *
 * ## Why these four cards and not the three subject rows again
 *
 * The head already states data availability, research capability and simulation authorization as
 * three separate facts. Repeating them here would be the page saying the same thing twice in two
 * different visual languages, and the second telling would win. So this section describes the
 * **pool**: the reserve it holds, the fee tier in force, the mechanism it resolved to, and the
 * venue's own identity. The three subject facts stay where they are, above everything.
 *
 * ## Why the reserve card refuses to call itself liquidity depth
 *
 * `reserveInUsd` is the one large number on the page, and it is the number a reader will most
 * want to read as "how much I could trade". It is not that. It is the pool's published reserve,
 * and the whole exit panel exists because reserve is not depth. The card says so in its own
 * availability line rather than leaving the correction to a panel further down the page.
 */
import { FEE_SOURCE_SHORT } from "../../../../../core/format/fee-source.js";
import { formatPct } from "../../../../../core/format/pct.js";
import { formatUsdCompact, formatMissing, missing } from "../../../../../core/format/usd.js";
import type { DashboardCard } from "./dashboard-types.js";
import type { Capability } from "../../../state/capability.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

export type PoolOverviewInput = {
  readonly snapshot: Snapshot;
  readonly capability: Capability;
  readonly date: string;
};

export function poolOverviewCards(input: PoolOverviewInput): readonly DashboardCard[] {
  return [
    reserveCard(input.snapshot),
    feeCard(input.snapshot),
    mechanismCard(input),
    venueCard(input.snapshot),
  ];
}

/**
 * The reserve, stated as the pool's own size and never as available depth.
 *
 * `reserveInUsd` is a string so the engine never loses precision; this is a display figure and
 * never travels back into the engine, so parsing it here is safe. A value that is not a number
 * renders as a dash with the reason, never as zero.
 */
function reserveCard(snapshot: Snapshot): DashboardCard {
  const parsed = Number(snapshot.pool.reserveInUsd);
  const finite = Number.isFinite(parsed);

  return {
    key: "overview-reserve",
    title: "Reserve on record",
    value: finite ? formatUsdCompact(parsed) : formatMissing(missing("The API published no readable reserve for this pool.")),
    valueNote: "published pool reserve",
    interpretation:
      "The size of the venue this position sits in, as the API reports it for the recorded day.",
    availability:
      "Reserve is not depth. A pool can hold a large reserve in a narrow band and still move on a " +
      "modest trade, so no price-impact or stress figure is computed from this number anywhere.",
    available: finite,
    bars: [],
    detailId: "exit",
  };
}

/** The fee tier in force, with the provenance of the number attached to it. */
function feeCard(snapshot: Snapshot): DashboardCard {
  const fee = snapshot.pool.feeTier;

  return {
    key: "overview-fee",
    title: "Fee tier",
    value: fee === null ? "\u2014" : formatPct(fee.value),
    valueNote: fee === null ? null : FEE_SOURCE_SHORT[fee.source],
    interpretation:
      "The fee this pool charges per swap, which is the largest positive term in the position's " +
      "net figure.",
    availability:
      fee === null
        ? "No step of the fee chain produced a value for this pool, so the tier is entered on the Size screen rather than guessed here."
        : "A tier is an input, not a measurement: for every Solana pool sampled the API recorded none, so the recorded value names its own source rather than claiming to be the pool's own.",
    available: fee !== null,
    bars: [],
    detailId: "fee-audit",
  };
}

/** The mechanism the snapshot resolved to, and what the classification made of it. */
function mechanismCard(input: PoolOverviewInput): DashboardCard {
  const { type } = input.snapshot.pool;
  const known = type !== "unknown";

  return {
    key: "overview-mechanism",
    title: "Mechanism",
    value: known ? type.toUpperCase() : "Unresolved",
    valueKind: "status",
    valueNote: known ? "recorded pool type" : null,
    interpretation: known
      ? "The pool mechanism the snapshot recorded, which decides whether the engine has a model to run."
      : "The snapshot was recorded without a mechanism, so no model can be chosen from it.",
    availability: input.capability.reason,
    available: known,
    bars: [],
    detailId: null,
  };
}

/** Which venue the pool is, so the reader knows what they are looking at. */
function venueCard(snapshot: Snapshot): DashboardCard {
  const { dex, poolCreatedAt } = snapshot.pool;

  return {
    key: "overview-venue",
    title: "Venue",
    value: dex ?? "Unlisted",
    valueKind: "status",
    valueNote: poolCreatedAt === null ? null : `created ${poolCreatedAt.slice(0, 10)}`,
    interpretation:
      "The exchange this pool runs on. Two pools pairing the same assets on two venues are two " +
      "different positions, not one market.",
    availability:
      dex === null
        ? "The API did not name this pool's venue, so the comparison panels cannot group it by exchange."
        : "The venue name is recorded, not inferred from the pool's display name.",
    available: dex !== null,
    bars: [],
    detailId: null,
  };
}
