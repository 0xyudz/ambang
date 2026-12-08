/**
 * Loading every committed snapshot, with the position the product would default to.
 *
 * ## Why every snapshot and not one
 *
 * Five of the six checks are single-pool claims, but the fourth — "costs flip the
 * sign of net" — is a search, and a search that only looked at one pool would report
 * "no such case" for a reason that is about the pool rather than about the model. So
 * the lab runs over the whole catalogue, and the row names whichever pool it found.
 *
 * ## Why the fee tier can make a target unusable
 *
 * `defaultPosition` returns `null` when the venue has no configured tier, because a
 * run with an invented fee answers a different question. Those snapshots are dropped
 * from the target list with their reason kept, so the page can say "3 of 3 snapshots
 * usable" instead of quietly checking fewer.
 */
import { useEffect, useState } from "react";

import { defaultPosition } from "../position/position-defaults.js";
import { loadIndex, loadSnapshot } from "../../state/snapshot-store.js";
import { gateFor, loadGateEvidence, trustedNow } from "../../state/run-gate.js";
import type { GateEvidence } from "../../../../application/gate-run.js";
import type { JudgeTarget } from "./check-types.js";
import type { SnapshotIndexEntry } from "../../state/snapshot-store.js";

export type JudgeTargetsLoad =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly targets: readonly JudgeTarget[];
      /** Snapshots dropped because no fee tier could be resolved, with the reason. */
      readonly skipped: readonly string[];
    }
  | { readonly status: "error"; readonly message: string };

export function useJudgeTargets(): JudgeTargetsLoad {
  const [state, setState] = useState<JudgeTargetsLoad>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;

    loadTargets()
      .then((loaded) => {
        if (!cancelled) setState(loaded);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ status: "error", message: describe(cause) });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

async function loadTargets(): Promise<JudgeTargetsLoad> {
  const entries = await loadIndex();
  if (entries.length === 0) {
    return {
      status: "error",
      message: "The catalogue holds no snapshots, so there is nothing to check. Run npm run snapshot first.",
    };
  }

  const evidence = await loadGateEvidence();
  const asOf = trustedNow();
  const { targets, skipped } = await buildTargets(entries, evidence, asOf);

  if (targets.length === 0) {
    return {
      status: "error",
      message: `No committed snapshot has a resolvable fee tier. ${skipped.join(" ")}`,
    };
  }

  return { status: "ready", targets, skipped };
}

/**
 * One target per committed snapshot, each carrying its own gate.
 *
 * Split out of `loadTargets` so each function stays inside the statement limit, and
 * because the two decisions here are separable: which snapshots can support a position at
 * all, and which of those the classifier will authorize. A refused gate is still a target
 * — the rows that need no engine keep running, and the rows that do report the refusal.
 */
async function buildTargets(
  entries: readonly SnapshotIndexEntry[],
  evidence: GateEvidence,
  asOf: string,
): Promise<{ targets: JudgeTarget[]; skipped: string[] }> {
  const targets: JudgeTarget[] = [];
  const skipped: string[] = [];

  for (const entry of entries) {
    const snapshot = await loadSnapshot(entry.pool, entry.date);
    const params = defaultPosition(snapshot);
    if (params === null) {
      // The date is part of the sentence because a pool can be committed on more than
      // one day: without it, two PancakeSwap snapshots produce the same sentence twice
      // and the reader cannot tell whether one pool was skipped or two.
      skipped.push(
        `${snapshot.pool.name} (${entry.pool.slice(0, 8)}…) on ${entry.date} has no known fee tier.`,
      );
      continue;
    }
    // The decision is made here, once per pool, against one instant for the whole
    // catalogue.
    targets.push({ snapshot, params, gate: gateFor(evidence, snapshot, params, asOf) });
  }

  return { targets, skipped };
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
