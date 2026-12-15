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
 *
 * ## Why each gate is asked for rather than computed
 *
 * This module used to classify locally, from the raw committed `registry.json`. The server
 * classifies from that file **after** merging the operator's deployment policies, and the
 * freshness policy is never committed, so the two answers differed for every pool: the lab
 * reported R36 for all of them while the server would have authorized. Each target's gate is
 * now `POST /api/simulation/authorize`'s answer, which is the same decision the run route
 * will act on — so a row that says "cannot run" says it for the reason the server gave.
 *
 * ## Why an unreachable service fails the load rather than refusing the targets
 *
 * A refusal is a decision; an outage is the absence of one. If the service cannot be asked,
 * every target would need a gate and there is none to give — so the page says the decision
 * could not be obtained instead of labelling three pools unauthorized on no evidence.
 */
import { useEffect, useState } from "react";

import { defaultPosition } from "../position/position-defaults.js";
import { loadIndex, loadSnapshot } from "../../state/snapshot-store.js";
import { requestAuthorization } from "../../state/authorization-client.js";
import { modelFor } from "../configurator/param-fields.js";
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

  const { targets, skipped, unavailable } = await buildTargets(entries);

  // An outage is reported as an outage. Labelling every target refused here would print a
  // rule id for a check that never ran.
  if (unavailable !== null) {
    return {
      status: "error",
      message:
        `The authorization service could not be asked, so no target has a decision: ${unavailable}. ` +
        "This is a failure of this deployment, not a verdict on the pools.",
    };
  }

  if (targets.length === 0) {
    return {
      status: "error",
      message: `No committed snapshot has a resolvable fee tier. ${skipped.join(" ")}`,
    };
  }

  return { status: "ready", targets, skipped };
}

/**
 * One target per committed snapshot, each carrying the server's decision for that pool.
 *
 * Split out of `loadTargets` so each function stays inside the statement limit, and
 * because the two decisions here are separable: which snapshots can support a position at
 * all, and which of those the server will authorize. A refused gate is still a target
 * — the rows that need no engine keep running, and the rows that do report the refusal.
 *
 * ## Why the requests are sequential
 *
 * One decision per pool, each naming its own address, and the lab is a foreground action a
 * reader started by clicking a button. Issuing them in parallel would put as many
 * simultaneous evidence reads on one deployment as there are committed snapshots, which is
 * a load this screen has no reason to create.
 */
async function buildTargets(entries: readonly SnapshotIndexEntry[]): Promise<{
  targets: JudgeTarget[];
  skipped: string[];
  unavailable: string | null;
}> {
  const targets: JudgeTarget[] = [];
  const skipped: string[] = [];

  for (const entry of entries) {
    const built = await buildTarget(entry);
    if (built.kind === "skipped") {
      skipped.push(built.reason);
      continue;
    }
    if (built.kind === "unavailable") return { targets, skipped, unavailable: built.message };

    targets.push(built.target);
  }

  return { targets, skipped, unavailable: null };
}

type BuiltTarget =
  | { readonly kind: "target"; readonly target: JudgeTarget }
  | { readonly kind: "skipped"; readonly reason: string }
  | { readonly kind: "unavailable"; readonly message: string };

/** One snapshot, its default position, and the server's decision about it. */
async function buildTarget(entry: SnapshotIndexEntry): Promise<BuiltTarget> {
  const snapshot = await loadSnapshot(entry.pool, entry.date);
  const params = defaultPosition(snapshot);

  if (params === null) {
    // The date is part of the sentence because a pool can be committed on more than
    // one day: without it, two PancakeSwap snapshots produce the same sentence twice
    // and the reader cannot tell whether one pool was skipped or two.
    return {
      kind: "skipped",
      reason: `${snapshot.pool.name} (${entry.pool.slice(0, 8)}…) on ${entry.date} has no known fee tier.`,
    };
  }

  // The model the position would ask for, which is the only field §7.2 reads. The date is
  // the catalogue's own day rather than one derived from `fetchedAt`: the server addresses
  // the file by its directory name, and deriving one from the other agrees only while the
  // stored offset is `Z`.
  const outcome = await requestAuthorization({
    pool: snapshot.pool.address,
    date: entry.date,
    model: modelFor(snapshot.pool.type),
  });

  if (!outcome.ok) return { kind: "unavailable", message: outcome.message };

  return { kind: "target", target: { snapshot, date: entry.date, params, gate: outcome.gate } };
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
