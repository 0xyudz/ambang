/**
 * One read-only RPC call: `getAccountInfo`.
 *
 * ## Why this is narrow on purpose
 *
 * `adapters/solana/rpc.ts` reads memos. It has no account access, and adding a
 * general RPC framework — a method registry, a retry policy, a subscription
 * manager — would be a second system to keep correct for the sake of one call.
 * This module sends exactly two read-only methods (`getAccountInfo` and
 * `getGenesisHash`), never signs, never submits, and never touches a wallet. It
 * cannot spend anything because it holds no key.
 *
 * `getGenesisHash` is here because a declared cluster is an operator input, not
 * evidence. Without a measured hash, "cluster match" would compare a declaration to
 * itself. One extra read makes the cluster a derived fact.
 *
 * ## The three failure kinds, and why they must not merge
 *
 * A capture tool's most dangerous defect is reporting "the account is not there"
 * when the truth is "the request never arrived". The first is a fact about the
 * chain that a human should act on; the second is a fact about the network that
 * should be retried and must never be recorded as evidence. So:
 *
 *   transport   the request did not complete: DNS, refused, reset, timeout
 *   rpc         the node answered with a JSON-RPC error object
 *   absent      the node answered, and `result.value` was null
 *   malformed   the node answered, and the body is not a readable account
 *
 * Only `absent` may ever be turned into a refusal about a pool. `transport` is
 * reported as an infrastructure failure and the run is allowed to fail.
 *
 * ## Why there is no retry
 *
 * A capture run is invoked by a human or a cron, records what it saw, and exits.
 * A retry inside the adapter would make one artifact's bytes the result of an
 * unknown number of attempts, which is a provenance claim the artifact cannot
 * express. The caller re-runs the whole capture, and the run summary says so.
 */
import { observationOf } from "../../core/registry/evidence-artifact.js";
import type {
  AccountObservation,
  ObservationRequest,
} from "../../core/registry/evidence-artifact.js";
import { requestHeaders, redactEndpoint } from "./rpc-target.js";
import type { RpcTarget } from "./rpc-target.js";

/** How the request ended, before any interpretation of the body. */
export type TransportOutcome =
  | { readonly kind: "response"; readonly status: number; readonly text: string }
  | { readonly kind: "timeout"; readonly detail: string }
  | { readonly kind: "network"; readonly detail: string };

/**
 * The result of one `getAccountInfo` attempt.
 *
 * `endpoint` is the **redacted** form. The authenticated URL never leaves
 * `fetch`, which is the only reason it is safe to put this value in a log line.
 */
export type AccountInfoResult =
  | { readonly ok: true; readonly observation: AccountObservation; readonly endpoint: string }
  | {
      readonly ok: false;
      readonly kind: "transport" | "rpc" | "absent" | "malformed";
      readonly detail: string;
      readonly endpoint: string;
    };

export type AccountInfoOptions = {
  readonly target: RpcTarget;
  readonly address: string;
  readonly commitment: "processed" | "confirmed" | "finalized";
  readonly timeoutMs: number;
  readonly fetchImpl: typeof fetch;
};

/** JSON-RPC over HTTP. The only methods this repository's capture path sends. */
const METHOD = "getAccountInfo";
const GENESIS_METHOD = "getGenesisHash";

/**
 * Reads the genesis hash of the configured endpoint.
 *
 * ## Why the capture needs this
 *
 * The operator states a cluster with `--cluster`. That is an input, and a check that
 * compares one declaration to another declaration proves only that they agree. The
 * genesis hash is the network's own identity: `getGenesisHash` returns a constant per
 * cluster, and `clusterOfGenesis` maps it back to a name. Recording it turns "the
 * operator said mainnet" into "the node said it is mainnet".
 *
 * ## Why a failure here is not fatal
 *
 * A capture whose genesis read failed still holds a true account observation; what it
 * lacks is the cluster proof. The caller records `genesisHash: null` and the verifier
 * reports `cluster-genesis` as `unknown`, which blocks. Losing the proof is not the
 * same as proving the wrong thing, and the two must not be reported alike.
 */
export async function getGenesisHash(options: GenesisOptions): Promise<GenesisResult> {
  const endpoint = redactEndpoint(options.target.endpoint);
  const transport = await post(
    options.target,
    { jsonrpc: "2.0", id: 1, method: GENESIS_METHOD, params: [] },
    options,
  );

  if (transport.kind !== "response") {
    return { ok: false, detail: transport.detail, endpoint };
  }
  if (transport.status < 200 || transport.status >= 300) {
    return { ok: false, detail: `HTTP ${transport.status}`, endpoint };
  }

  return genesisOf(transport.text, endpoint);
}

/** The body's `result` as a hash string, or a named failure. */
function genesisOf(text: string, endpoint: string): GenesisResult {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, detail: "response body is not JSON", endpoint };
  }

  const rpcError = rpcErrorOf(body);
  if (rpcError !== null) return { ok: false, detail: rpcError, endpoint };

  const result = recordOf(body)?.result;
  if (typeof result !== "string" || result === "") {
    return { ok: false, detail: "response carries no genesis hash string", endpoint };
  }

  return { ok: true, genesisHash: result, endpoint };
}

export type GenesisOptions = {
  readonly target: RpcTarget;
  readonly timeoutMs: number;
  readonly fetchImpl: typeof fetch;
};

export type GenesisResult =
  | { readonly ok: true; readonly genesisHash: string; readonly endpoint: string }
  | { readonly ok: false; readonly detail: string; readonly endpoint: string };

/**
 * Posts one JSON-RPC body and reports only how the request ended.
 *
 * Shared by both methods so the timeout and scrub behaviour cannot drift between
 * them: a second copy of this would be a second place for a secret to leak.
 */
async function post(
  target: RpcTarget,
  body: unknown,
  options: { readonly timeoutMs: number; readonly fetchImpl: typeof fetch },
): Promise<TransportOutcome> {
  try {
    const response = await options.fetchImpl(target.endpoint, {
      method: "POST",
      headers: requestHeaders(target),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs),
    });

    return { kind: "response", status: response.status, text: await response.text() };
  } catch (error) {
    return transportFailure(error);
  }
}

/**
 * Fetches one account and classifies the outcome.
 *
 * The deadline is created by `AbortSignal.timeout` rather than by a timer this
 * module owns, so a hang cannot outlive the call: an abandoned socket is the one
 * failure that would otherwise leave a cron job alive forever.
 */
export async function getAccountInfo(options: AccountInfoOptions): Promise<AccountInfoResult> {
  const endpoint = redactEndpoint(options.target.endpoint);
  const transport = await post(
    options.target,
    {
      jsonrpc: "2.0",
      id: 1,
      method: METHOD,
      params: [options.address, { encoding: "base64", commitment: options.commitment }],
    },
    options,
  );

  if (transport.kind !== "response") {
    return { ok: false, kind: "transport", detail: transport.detail, endpoint };
  }
  if (transport.status < 200 || transport.status >= 300) {
    return { ok: false, kind: "rpc", detail: `HTTP ${transport.status}`, endpoint };
  }

  return interpret(transport.text, options, endpoint);
}

/**
 * A thrown fetch, split into timeout and everything else.
 *
 * The message is kept because it is what a human needs to fix the problem, but it
 * is passed through `scrub`, because a `fetch` error message can echo the URL it
 * failed on — and that URL is the secret.
 */
function transportFailure(error: unknown): TransportOutcome {
  const detail = scrub(error instanceof Error ? `${error.name}: ${error.message}` : String(error));

  return error instanceof Error && error.name === "TimeoutError"
    ? { kind: "timeout", detail }
    : { kind: "network", detail };
}

/**
 * Parses the body and turns it into an observation, a refusal or a failure.
 *
 * A JSON-RPC `error` member is an RPC failure even though the HTTP status was 200:
 * a node reports `-32602` (bad params) and rate limits that way, and calling that
 * "the account is absent" would be a fabricated fact about the chain.
 */
function interpret(text: string, options: AccountInfoOptions, endpoint: string): AccountInfoResult {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, kind: "malformed", detail: "response body is not JSON", endpoint };
  }

  const rpcError = rpcErrorOf(body);
  if (rpcError !== null) return { ok: false, kind: "rpc", detail: rpcError, endpoint };

  const read = observationOf(body, requestOf(options));
  if (!read.ok) return { ok: false, kind: read.kind, detail: read.detail, endpoint };

  return { ok: true, observation: read.observation, endpoint };
}

/** The request that produced this observation, as the artifact will record it. */
function requestOf(options: AccountInfoOptions): ObservationRequest {
  return { address: options.address, cluster: options.target.cluster };
}

/**
 * The JSON-RPC error as one line, or `null` when the body carries none.
 *
 * Only `code` and `message` are read. A provider sometimes echoes the endpoint or
 * the request id in `data`, and none of that is useful to a human debugging a
 * capture while all of it is a leak risk.
 */
function rpcErrorOf(body: unknown): string | null {
  const record = recordOf(body);
  const error = record === null ? null : recordOf(record.error);
  if (error === null) return null;

  return `JSON-RPC error${codeOf(error)}: ${messageOf(error)}`;
}

/** The `code` as a leading fragment, or `""` when the node did not send one. */
function codeOf(error: Readonly<Record<string, unknown>>): string {
  return typeof error.code === "number" ? ` ${error.code}` : "";
}

/**
 * The `message`, scrubbed, or a placeholder.
 *
 * A node that sends an error object with no message still failed, and saying
 * "unspecified" records that honestly rather than dropping the failure.
 */
function messageOf(error: Readonly<Record<string, unknown>>): string {
  return typeof error.message === "string" ? scrub(error.message) : "unspecified";
}

/** A plain record, or `null` for `null`, an array or a scalar. */
function recordOf(value: unknown): Readonly<Record<string, unknown>> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;

  return value as Readonly<Record<string, unknown>>;
}

/**
 * Removes anything that looks like a credential from a message about to be logged.
 *
 * Two passes, because two shapes leak: an absolute URL (which can carry a query
 * key or a path key) and a long opaque token (which a provider may embed in a
 * message with no URL around it). The token rule is deliberately blunt: a false
 * positive costs a redacted word in an error line, and a false negative costs the
 * key.
 */
function scrub(text: string): string {
  return text
    .replace(/https?:\/\/[^\s"']+/g, (match) => redactEndpoint(match))
    .replace(/[A-Za-z0-9_-]{32,}/g, "<redacted>");
}
