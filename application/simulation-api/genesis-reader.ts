/**
 * The runtime genesis reader: one RPC call, to the endpoint the deployment configured.
 *
 * ## Why this is its own module
 *
 * `verify-runtime-genesis.ts` decides whether a measured hash names the declared cluster. It
 * must not also know how to reach an endpoint, because that would put transport — timeouts,
 * headers, a fetch implementation — inside a decision that has to stay pure enough to test
 * against literals. So the decision and the measurement are separate, and this is the
 * measurement.
 *
 * ## Why the endpoint comes from configuration and never from the request
 *
 * The check exists because a deployment can be pointed at the wrong cluster by an env var, a
 * misconfiguration or a hostile proxy. If a client could name the endpoint, the check would
 * measure whatever the client chose and the whole property would evaporate. So the target is
 * resolved here from the deployment's own environment record, and `readTarget` validates it
 * against the declared cluster before a byte is sent.
 *
 * ## Why a bad configuration is a reader that answers `ok: false`
 *
 * `RunSimulationDeps.readGenesis` is required, so a deployment with no `SOLANA_RPC_URL` still
 * has to supply *something*. It supplies a reader that reports the configuration problem as a
 * failed read, and R50 refuses with a detail naming the variable. That is better than an
 * optional field: an absent reader and a broken endpoint are both refusals, but only one of
 * them tells the operator which variable to set.
 */
import { getGenesisHash } from "../../adapters/solana/get-account-info.js";
import { readTarget } from "../../adapters/solana/rpc-target.js";
import type { Cluster } from "../../adapters/solana/rpc-target.js";
import type { GenesisReader, GenesisReading } from "../verify-runtime-genesis.js";

/** The three variables `readTarget` reads, passed as a record so no module reads `process.env`. */
export type RpcEnv = Readonly<Record<string, string | undefined>>;

/** How long one genesis read may take before it is a failed read rather than a hang. */
const TIMEOUT_MS = 10_000;

export type GenesisReaderInput = {
  /** The cluster the deployment declares. `readTarget` refuses an endpoint inconsistent with it. */
  readonly cluster: Cluster;
  /** The deployment's environment record, already narrowed to the RPC variables. */
  readonly rpcEnv: RpcEnv;
  /** Injectable so a test can drive the real reader without a socket. */
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
};

/**
 * Builds the reader `runSimulation` calls once per run.
 *
 * The target is resolved **inside** the returned function rather than at build time, so a
 * deployment that rotates its endpoint or adds an auth header does not need a restart to be
 * measured — and, more importantly, so a failed resolution is reported per run as a refusal
 * rather than as a startup crash that hides which variable was wrong.
 */
export function buildGenesisReader(input: GenesisReaderInput): GenesisReader {
  return async (): Promise<GenesisReading> => {
    const target = readTarget(input.cluster, input.rpcEnv);
    if (!target.ok) return { ok: false, detail: target.detail };

    const result = await getGenesisHash({
      target: target.target,
      timeoutMs: input.timeoutMs ?? TIMEOUT_MS,
      fetchImpl: input.fetchImpl ?? fetch,
    });

    return result.ok
      ? { ok: true, genesisHash: result.genesisHash }
      : { ok: false, detail: result.detail };
  };
}
