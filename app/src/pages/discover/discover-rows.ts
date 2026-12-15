/**
 * One Discover row, assembled from files rather than from a list of pools.
 *
 * ## Why a row is a value and not a component's local state
 *
 * Everything a card prints is decided here: which snapshot it read, what Ambang can do with the
 * pool, and which optional recordings exist. A card that computed any of those itself would be a
 * second place where "can this pool be simulated" is answered, and the second answer is the one
 * that goes stale.
 *
 * ## Why the capability comes from the server's decision and not from `capabilityOf`
 *
 * `capabilityOf` classifies the raw committed `registry.json`, which never carries the
 * deployment's freshness policy: an operator supplies it through the environment and the server
 * merges it before classifying. So a browser-side classification is R36 for every pool, and a
 * card built from it renders "Research only / R36" and withholds `Analyze in Planner` on a
 * deployment the server would authorize. The row therefore takes the decision the server already
 * computed — the same `RunGate` the run route acts on — and maps it through
 * `capabilityFromAuthorization`. `capabilityOf` is still used by the surfaces that *describe*
 * committed bytes; it is not used to decide whether a run may happen.
 *
 * ## Why the snapshot is still loaded here
 *
 * The figures on the card are the pool's recorded numbers, and those are facts about the file.
 * They are independent of the authorization, so a refused pool still shows its TVL, volume and
 * history depth: the card states what Ambang may do *and* what was recorded, and a reader needs
 * both.
 *
 * ## Why `capability` is per row and not once for the page
 *
 * A decision is per pool: R04 looks the address up in the registry, R41 depends on the mechanism
 * recorded for *that* entry, and the requested model comes from that pool's own snapshot. A
 * page-level verdict would have to be the weakest of them and would then be wrong for every
 * other row.
 */
import { authorizationUnavailableCapability, capabilityFromAuthorization } from "../../state/capability.js";
import type { Capability } from "../../state/capability.js";
import type { AuthorizationOutcome } from "../../state/authorization-client.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

/** Which optional recordings exist for a pool. Absent is a fact, not a zero. */
export type Coverage = {
  readonly hourly: boolean;
  readonly basis: boolean;
  readonly exit: boolean;
};

export type DiscoverRow = {
  readonly entry: SnapshotIndexEntry;
  readonly snapshot: Snapshot | null;
  /** Tickers from `data/tokens.json`, in pair order. Empty when unrecorded. */
  readonly symbols: readonly string[];
  readonly capability: Capability;
  readonly coverage: Coverage;
};

export type RowSources = {
  readonly details: ReadonlyMap<string, Snapshot>;
  readonly symbols: ReadonlyMap<string, readonly string[]>;
  readonly basisPools: ReadonlySet<string>;
  readonly exitPools: ReadonlySet<string>;
  /**
   * The server's decision for each pool, keyed by pool address.
   *
   * A missing entry means the question has not been answered yet — still loading, or a pool whose
   * request has not been issued. That is `authorization-unavailable` with the loading sentence,
   * never a refusal: a decision that has not arrived is not a decision against the pool.
   */
  readonly decisions: ReadonlyMap<string, AuthorizationOutcome>;
};

/**
 * The sentence a card prints while its decision is still in flight.
 *
 * Deliberately not the failure's wording: "could not be asked" would be false while a request is
 * open, and a reader who saw it would reasonably retry a page that is already working.
 */
const PENDING = "The authorization service has not answered yet, so nothing is claimed about this pool.";

export function buildRow(entry: SnapshotIndexEntry, sources: RowSources): DiscoverRow {
  const snapshot = sources.details.get(entry.pool) ?? null;

  return {
    entry,
    snapshot,
    symbols: sources.symbols.get(entry.pool) ?? [],
    capability: capabilityOfDecision(snapshot, sources.decisions.get(entry.pool)),
    coverage: {
      // `hour` is optional in the snapshot schema, so its presence is a recorded fact
      // about this pool rather than a setting.
      hourly: (snapshot?.series.hour?.length ?? 0) > 0,
      basis: sources.basisPools.has(entry.pool),
      exit: sources.exitPools.has(entry.pool),
    },
  };
}

/**
 * The row's capability, from the server's decision where one has arrived.
 *
 * ## Why a pool with no snapshot is decided before the decision is read
 *
 * `data-unavailable` is a claim about the file, and it holds whatever the server says about
 * simulation: there is nothing to read, so there is nothing to run either. Reporting
 * `authorization-unavailable` for a pool whose snapshot is missing would name a service failure
 * where the actual fact is an absent recording — the wrong remedy, aimed at the wrong person.
 */
function capabilityOfDecision(
  snapshot: Snapshot | null,
  outcome: AuthorizationOutcome | undefined,
): Capability {
  if (snapshot === null) return noSnapshotCapability();
  if (outcome === undefined) return authorizationUnavailableCapability(PENDING);

  return capabilityFromAuthorization(outcome);
}

/**
 * The capability for a pool whose snapshot the index names but which could not be read.
 *
 * `data-unavailable` and not `authorization-unavailable`: the file is the missing thing, and no
 * amount of asking the authorization service again will produce it.
 */
function noSnapshotCapability(): Capability {
  return {
    state: "data-unavailable",
    reason:
      "The index names a snapshot for this pool, but the file could not be read. " +
      "Nothing about this pool has been recorded, so nothing can be classified.",
    rule: null,
    status: "insufficient-data",
  };
}

/** Every recorded day for one pool, newest first. Used by the detail view. */
export function recordedDates(
  entries: readonly SnapshotIndexEntry[],
  pool: string,
): readonly SnapshotIndexEntry[] {
  return entries
    .filter((entry) => entry.pool === pool)
    .slice()
    .sort((left, right) => (left.date < right.date ? 1 : -1));
}
