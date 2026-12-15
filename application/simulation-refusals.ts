/**
 * The refusal the run path raises about the *data*, as opposed to the pool's evidence.
 *
 * ## Why this is a separate module
 *
 * `run-simulation.ts` is the use case: it reads, verifies, authorizes, simulates and builds a
 * receipt. The check here asks whether the *snapshot* is the data the run was authorized for
 * (R45). That is a fact about a file, it needs no classifier, and it must run **before** the
 * engine computes anything.
 *
 * Keeping it here means the use case stays a readable sequence of steps, and the refusal has
 * one place to live. It also means the R45 comparison can be tested without constructing a
 * whole simulation run.
 *
 * ## Why the hourly-gap refusal that used to live here is gone
 *
 * It was `assertHourlyGap`: a deployment threshold (`maxHourlyGapSeconds`) that refused the
 * whole run when `series.hour` had a hole wider than it. That was a universal restriction
 * built on a provider assumption, and the assumption is measurably false. `simulate` is
 * passed `snapshot.series.day` and nothing else, and it is index-based — it walks the candles
 * it was given and never converts a timestamp into an elapsed duration. A hole in the hourly
 * series cannot change one number the run produces.
 *
 * The two calculations that *do* read the hourly series are the Resolution Gap and the
 * trading-hours profile, and each assesses the rows it actually reads at its own call site.
 * A hole is reported there as a limitation on the finding, which is what it is; it is never
 * repaired by interpolation and never turned into a veto over a calculation that does not
 * read it.
 *
 * ## Why R45 throws rather than returns
 *
 * `SimulationRefused` is the run path's only refusal channel, and `runSimulation` is a
 * promise-returning use case rather than a total function. Returning a value here would force
 * every caller to check it and would let one forget. The classifier is total because it is
 * called by the browser and the verifier; this is not.
 */
import type { Snapshot } from "../core/types/snapshot.js";
import { SimulationRefused } from "./simulation-refused.js";

/**
 * R45: the snapshot must describe the pool the run is authorized for.
 *
 * ## The defect this closes
 *
 * The snapshot is read *by* `request.pool` — it is the directory name — but nothing compared
 * the address **inside** the file to the pool being authorized. A snapshot stored at
 * `snapshots/<poolA>/<date>.json` whose contents describe pool B was therefore simulated under
 * pool A's authorization, and the receipt named pool A. Phase 10.9.6.12 probe P-8 issued
 * exactly that receipt: pool `AUTHORIZEDPOOL` over `SOMEOTHERPOOLS_CANDLES`.
 *
 * ## Why the hash does not already cover this
 *
 * `canonicalHash` is computed over the file and stored in the same file, so an editor can
 * rewrite the address and recompute the hash and the hash check will accept it. The hash
 * proves the file is internally consistent; it cannot prove the file belongs to the pool it is
 * filed under. Those are different claims, and only the second one is about pool identity.
 *
 * ## Why it runs before the gate
 *
 * The binding is a fact about the data, not about the pool's evidence. Checking it first means
 * a forged snapshot is refused without the registry being read, and it cannot be repaired by
 * registering the pool whose candles were spliced in — an entry for pool B does not make pool
 * A's authorization correct.
 *
 * ## Why the comparison is exact
 *
 * Solana addresses are base58, which is case-sensitive, so `toLowerCase()` would be a different
 * check than the address space requires. Both sides must also be non-empty strings: a missing
 * address is not "nothing to compare", it is a snapshot that cannot state which pool it belongs
 * to, and failing closed is the only answer that does not silently skip the rule.
 */
export function assertPoolBinding(
  snapshot: Snapshot,
  request: { readonly pool: string; readonly date: string },
): void {
  const declared: unknown = snapshot.pool.address;
  const requested: unknown = request.pool;

  if (typeof declared !== "string" || declared.length === 0) {
    throw new SimulationRefused(
      "R45",
      `runSimulation: snapshot for ${request.pool}/${request.date} declares no pool address, ` +
        "so it cannot be bound to the requested pool",
    );
  }

  if (typeof requested !== "string" || requested.length === 0) {
    throw new SimulationRefused(
      "R45",
      "runSimulation: the request named no pool, so no snapshot can be bound to it",
    );
  }

  if (declared === requested) return;

  throw new SimulationRefused(
    "R45",
    `runSimulation: snapshot for ${request.date} describes pool ${declared} but the run ` +
      `is authorized for pool ${requested}. Refusing to simulate one pool's candles ` +
      "under another pool's authorization.",
  );
}

