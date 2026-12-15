/**
 * The runtime genesis check: the RPC the run will talk to must be the cluster it claims.
 *
 * ## The defect this closes
 *
 * Every capture records a genesis hash, and the verifier compares it to the declared cluster.
 * That is a check on **stored bytes**: it proves a past capture claimed the right network. It
 * says nothing about the endpoint the *running process* will talk to. A deployment pointed at a
 * devnet node — by a misconfiguration, an env var, or a hostile proxy — would authorize a run
 * against evidence captured on mainnet and then serve devnet data, and every stored check would
 * still pass.
 *
 * So the check is a **measurement, not a comparison of declarations**: ask the configured
 * endpoint for its genesis hash, and require that the answer names the cluster the deployment
 * declared. A declaration compared to itself proves nothing (the same reasoning as
 * `adapters/solana/rpc-target.ts`).
 *
 * ## Why this is asynchronous and lives here
 *
 * It needs the network, and `classify` is a total synchronous pure function. `application/` is
 * the layer allowed to await, and `runSimulation` is already a promise-returning use case, so
 * the await sits at the one boundary that already has one. `core/` stays pure and the browser
 * bundle never imports this module.
 *
 * ## Why the caller cannot supply the genesis hash
 *
 * `verifyRuntimeGenesis` takes no caller hash. The hash is read from the endpoint the
 * **deployment** configured (`trusted` in `RunSimulationDeps`), so a request body, a query
 * parameter or a browser cannot influence it. That is what makes the check a bound on the
 * execution path rather than a suggestion: there is no parameter through which a client could
 * assert a cluster.
 *
 * ## What it does not establish
 *
 * That the endpoint is honest. A node that lies about its genesis hash is indistinguishable from
 * an honest node on that network — this check detects the wrong network, not a malicious
 * provider. It also does not re-read any pool state; that is S2.
 */
import { clusterOfGenesis } from "../adapters/solana/rpc-target.js";
import { refusalOf } from "../core/registry/rules.js";
import type { Cluster } from "../adapters/solana/rpc-target.js";
import type { RuleRefusal } from "../core/types/classification.js";

/** The one RPC method this check sends, and the only thing it needs from an endpoint. */
export type GenesisReader = () => Promise<GenesisReading>;

export type GenesisReading =
  | { readonly ok: true; readonly genesisHash: string }
  | { readonly ok: false; readonly detail: string };

export type GenesisDecision =
  | { readonly ok: true; readonly cluster: Cluster }
  | { readonly ok: false; readonly refusal: RuleRefusal };

/**
 * Reads the configured endpoint's genesis hash and requires it to name `expected`.
 *
 * Four distinct refusals, and they are separated because they need different responses:
 *
 *   - `read-failed` — the RPC did not answer; retry, or check the endpoint's health
 *   - `unrecognised-genesis` — the endpoint answered with a hash naming no known cluster, which
 *     is what a private cluster, a fork, or a lying node looks like
 *   - `cluster-mismatch` — the endpoint is a real cluster, but the wrong one
 *   - `no-reader` — the caller never wired a reader, so no measurement happened
 *
 * A missing reader is not "skip the check": it is R50 with a detail naming the gap, because a
 * check that silently does not run is the failure mode this whole phase is about.
 */
export async function verifyRuntimeGenesis(input: {
  readonly expected: Cluster;
  readonly readGenesis: GenesisReader | undefined;
}): Promise<GenesisDecision> {
  if (typeof input.readGenesis !== "function") {
    return { ok: false, refusal: refusalOf("R50", "no-genesis-reader") };
  }

  const reading = await readSafely(input.readGenesis);
  if (!reading.ok) return { ok: false, refusal: refusalOf("R50", `read-failed:${reading.detail}`) };

  const measured = clusterOfGenesis(reading.genesisHash);
  if (measured === null) {
    return { ok: false, refusal: refusalOf("R50", "unrecognised-genesis") };
  }
  if (measured !== input.expected) {
    return { ok: false, refusal: refusalOf("R50", `cluster-mismatch:${measured}`) };
  }

  return { ok: true, cluster: measured };
}

/**
 * A reader that rejects has not read anything.
 *
 * The `try` is here rather than at each call site so a transport failure and a malformed
 * response are reported through one channel. Both are `read-failed`, and the detail is the
 * transport's own sentence, which names a status or a timeout rather than a credential —
 * `getAccountInfo`/`getGenesisHash` already redact the endpoint.
 */
async function readSafely(reader: GenesisReader): Promise<GenesisReading> {
  try {
    return await reader();
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}
