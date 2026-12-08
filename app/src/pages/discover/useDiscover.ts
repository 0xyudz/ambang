/**
 * Discover's data: the catalogue, one snapshot per pool, the recordings beside it, and
 * the evidence that decides each pool's capability.
 *
 * ## Why the evidence is loaded here rather than per card
 *
 * `loadGateEvidence` caches one read per page load, and `capabilityOf` is a pure call on
 * the result. Loading it once and passing it down means two cards cannot classify
 * against two reads of the same file, and a card never fetches anything itself.
 *
 * ## Why every optional file is allowed to fail
 *
 * A missing `data/basis/index.json` means no wrapper was scanned; a missing
 * `data/exit/index.json` means no exit route was. Both are ordinary states of a fresh
 * clone, and neither should take the page down. A malformed one is a different fact —
 * it means a committed file is wrong — and it is reported as a sentence rather than
 * swallowed, because a page that silently shows nothing is worse than one that says why.
 *
 * ## Why the instant is read once per mount
 *
 * `classify` decides freshness against the instant it is given. A fresh `Date` on every
 * render would reclassify the whole catalogue on each keystroke and could judge two rows
 * rendered a moment apart at two different instants.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { loadGateEvidence, trustedNow } from "../../state/run-gate.js";
import { getState, loadIndex, loadSnapshot, subscribe } from "../../state/snapshot-store.js";
import { latestByPool } from "../pool-picker/pool-selection.js";
import { buildRow } from "./discover-rows.js";
import { loadSides } from "./discover-sides.js";
import type { DiscoverRow, RowSources } from "./discover-rows.js";
import type { Sides } from "./discover-sides.js";
import type { GateEvidence } from "../../../../application/gate-run.js";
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

export function useDiscover(): DiscoverState {
  // The third argument is the server snapshot. `getState` is a plain module-level read
  // with no I/O, so it is safe to call during server rendering, and supplying it is what
  // lets a test render this page with `renderToStaticMarkup`. Without it React throws
  // "Missing getServerSnapshot" and the whole Discover surface becomes unreachable from
  // a test — which is a large part of the product with no render coverage.
  const store = useSyncExternalStore(subscribe, getState, getState);
  const [details, setDetails] = useState<ReadonlyMap<string, Snapshot>>(() => new Map());
  const [sides, setSides] = useState<Sides>(NO_SIDES);
  const [evidence, setEvidence] = useState<GateEvidence | null>(null);
  const [asOf] = useState(trustedNow);
  const entries = useMemo(() => latestByPool(store.entries), [store.entries]);

  useEffect(() => {
    loadIndex().catch(() => undefined);
    void loadSides().then(setSides);
    void loadGateEvidence().then(setEvidence);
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

  return assemble({
    storeStatus: store.status,
    storeError: store.error,
    entries,
    details,
    sides,
    evidence,
    asOf,
  });
}

type AssembleInput = {
  readonly storeStatus: string;
  readonly storeError: string | null;
  readonly entries: readonly SnapshotIndexEntry[];
  readonly details: ReadonlyMap<string, Snapshot>;
  readonly sides: Sides;
  readonly evidence: GateEvidence | null;
  readonly asOf: string;
};

/** The page state, once every input is known. */
function assemble(input: AssembleInput): DiscoverState {
  const status = statusOf(input.storeStatus, input.evidence);
  if (status !== "ready" || input.evidence === null) {
    return { status, rows: [], error: input.storeError, warnings: input.sides.warnings };
  }

  const sources: RowSources = {
    details: input.details,
    symbols: input.sides.symbols,
    basisPools: input.sides.basisPools,
    exitPools: input.sides.exitPools,
    evidence: input.evidence,
    asOf: input.asOf,
  };

  return {
    status: "ready",
    rows: input.entries.map((entry) => buildRow(entry, sources)),
    error: null,
    warnings: input.sides.warnings,
  };
}

function statusOf(storeStatus: string, evidence: GateEvidence | null): DiscoverState["status"] {
  if (storeStatus === "idle" || storeStatus === "loading") return "loading";
  if (storeStatus === "error") return "error";
  if (storeStatus === "empty") return "empty";
  // A row cannot claim a capability before the evidence that decides it has arrived.
  if (evidence === null) return "loading";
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
