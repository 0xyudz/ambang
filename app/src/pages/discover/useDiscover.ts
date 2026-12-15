/**
 * Discover's data: the catalogue, one snapshot per pool, the recordings beside it, and the
 * server's authorization decision for each pool.
 *
 * ## Why the decisions are loaded here rather than per card
 *
 * A card is a render function: it cannot await, and one `useEffect` per card would issue a
 * request per render of a six-pool catalogue. So the page asks once per visible pool,
 * `loadDecision` coalesces concurrent callers through a shared cache, and the answers arrive as
 * values the cards render. A card therefore never fetches anything and cannot form an opinion of
 * its own.
 *
 * ## Why the browser no longer classifies the registry
 *
 * It used to, with `capabilityOf` over the raw committed `registry.json`. That file never carries
 * the deployment's freshness policy — the operator supplies it through the environment and the
 * server merges it before classifying — so the browser's answer was R36 for every pool, and every
 * card rendered "Research only / R36" on a deployment that would have authorized the run. The
 * decision now comes from the server, which already holds the policy, the trust anchor and the
 * clock.
 *
 * ## Why every optional file is allowed to fail
 *
 * A missing `data/basis/index.json` means no wrapper was scanned; a missing
 * `data/exit/index.json` means no exit route was. Both are ordinary states of a fresh
 * clone, and neither should take the page down. A malformed one is a different fact —
 * it means a committed file is wrong — and it is reported as a sentence rather than
 * swallowed, because a page that silently shows nothing is worse than one that says why.
 *
 * ## Why a decision is asked for every pool in the catalogue, not only the visible ones
 *
 * "Visible" depends on a filter the page holds above this hook, and a decision requested only
 * when a row is rendered would arrive after the reader has already read the card. The catalogue is
 * six pools here, and the requests are coalesced and issued in parallel, so asking for all of them
 * once is both simpler and what makes a card's first paint already correct.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { getState, loadIndex, loadSnapshot, subscribe } from "../../state/snapshot-store.js";
import { loadDecision, resetDecisionCache } from "./discover-authorizations.js";
import { latestByPool } from "../pool-picker/pool-selection.js";
import { modelFor } from "../configurator/param-fields.js";
import { buildRow } from "./discover-rows.js";
import { loadSides } from "./discover-sides.js";
import type { AuthorizationOutcome } from "../../state/authorization-client.js";
import type { DiscoverRow, RowSources } from "./discover-rows.js";
import type { Sides } from "./discover-sides.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

export type DiscoverState = {
  readonly status: "loading" | "ready" | "empty" | "error";
  readonly rows: readonly DiscoverRow[];
  readonly error: string | null;
  /** Recordings that could not be read, named. Empty when all of them loaded. */
  readonly warnings: readonly string[];
};

const NO_SIDES: Sides = {
  symbols: new Map(),
  basisPools: new Set(),
  exitPools: new Set(),
  warnings: [],
};

const NO_DECISIONS: ReadonlyMap<string, AuthorizationOutcome> = new Map();

export function useDiscover(): DiscoverState {
  // The third argument is the server snapshot. `getState` is a plain module-level read
  // with no I/O, so it is safe to call during server rendering, and supplying it is what
  // lets a test render this page with `renderToStaticMarkup`. Without it React throws
  // "Missing getServerSnapshot" and the whole Discover surface becomes unreachable from
  // a test — which is a large part of the product with no render coverage.
  const store = useSyncExternalStore(subscribe, getState, getState);
  const [details, setDetails] = useState<ReadonlyMap<string, Snapshot>>(() => new Map());
  const [sides, setSides] = useState<Sides>(NO_SIDES);
  const [decisions, setDecisions] = useState(NO_DECISIONS);
  const entries = useMemo(() => latestByPool(store.entries), [store.entries]);

  useEffect(() => {
    loadIndex().catch(() => undefined);
    void loadSides().then(setSides);
  }, []);

  useEffect(() => {
    if (store.status !== "ready") return;

    let cancelled = false;
    loadDetails(entries).then((loaded) => {
      if (!cancelled) setDetails(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [store.status, entries]);

  useEffect(() => {
    if (store.status !== "ready") return;

    let cancelled = false;
    void loadDecisions(entries).then((loaded) => {
      if (!cancelled) setDecisions(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [store.status, entries]);

  return assemble({ storeStatus: store.status, storeError: store.error, entries, details, sides, decisions });
}

type AssembleInput = {
  readonly storeStatus: string;
  readonly storeError: string | null;
  readonly entries: readonly SnapshotIndexEntry[];
  readonly details: ReadonlyMap<string, Snapshot>;
  readonly sides: Sides;
  readonly decisions: ReadonlyMap<string, AuthorizationOutcome>;
};

/** The page state, once every input is known. */
function assemble(input: AssembleInput): DiscoverState {
  const status = statusOf(input.storeStatus);
  if (status !== "ready") {
    return { status, rows: [], error: input.storeError, warnings: input.sides.warnings };
  }

  const sources: RowSources = {
    details: input.details,
    symbols: input.sides.symbols,
    basisPools: input.sides.basisPools,
    exitPools: input.sides.exitPools,
    decisions: input.decisions,
  };

  return {
    status: "ready",
    rows: input.entries.map((entry) => buildRow(entry, sources)),
    error: null,
    warnings: input.sides.warnings,
  };
}

/**
 * The page's own status.
 *
 * Deliberately blind to the decisions. Whether a pool may be simulated is a fact about one pool,
 * and a decision that has not arrived is rendered on the card that needs it — never by closing
 * the page. Folding the decisions in here would make a failed authorization request hide the
 * whole catalogue, which is exactly the coupling this page exists to avoid: research must stay
 * open in every authorization state.
 */
function statusOf(storeStatus: string): DiscoverState["status"] {
  if (storeStatus === "idle" || storeStatus === "loading") return "loading";
  if (storeStatus === "error") return "error";
  if (storeStatus === "empty") return "empty";
  return "ready";
}

/** One fetch per pool, in parallel. A failed snapshot leaves that row without one. */
async function loadDetails(
  entries: readonly SnapshotIndexEntry[],
): Promise<ReadonlyMap<string, Snapshot>> {
  const pairs = await Promise.all(
    entries.map(async (entry) => {
      const snapshot = await loadSnapshot(entry.pool, entry.date).catch(() => null);
      return [entry.pool, snapshot] as const;
    }),
  );

  return new Map(pairs.filter((pair): pair is readonly [string, Snapshot] => pair[1] !== null));
}

/**
 * The server's decision for every pool, in parallel, keyed by address.
 *
 * `modelFor` reads the mechanism from the snapshot's own `pool.type`, which is the same rule the
 * configurator uses to choose the engine — so Discover cannot ask about a model the Planner would
 * never request for that pool. A snapshot that could not be read has no mechanism to ask about, so
 * it is skipped: `buildRow` reports it as `data-unavailable`, which is the fact about the file.
 */
async function loadDecisions(
  entries: readonly SnapshotIndexEntry[],
): Promise<ReadonlyMap<string, AuthorizationOutcome>> {
  const pairs = await Promise.all(
    entries.map(async (entry) => {
      const snapshot = await loadSnapshot(entry.pool, entry.date).catch(() => null);
      if (snapshot === null) return null;

      const outcome = await loadDecision({
        pool: entry.pool,
        date: entry.date,
        model: modelFor(snapshot.pool.type),
      });
      return [entry.pool, outcome] as const;
    }),
  );

  return new Map(
    pairs.filter(
      (pair): pair is readonly [string, AuthorizationOutcome] => pair !== null,
    ),
  );
}

/** Test-only: forget cached decisions, so a case can supply its own answers. */
export { resetDecisionCache };
