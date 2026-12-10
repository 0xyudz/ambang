/**
 * What a capture talks to: one cluster, one endpoint, and optional header auth.
 *
 * ## Why the cluster is declared rather than inferred
 *
 * A URL does not reliably name a cluster. `https://api.mainnet-beta.solana.com`
 * does, but a provider's endpoint is opaque and a proxy can point anywhere. So the
 * cluster is an **input** the operator states, and the capture records a
 * *measured* genesis hash alongside it. The verifier then compares the two. A
 * cluster name that could be derived from a URL string would be a guess wearing a
 * fact's clothes.
 *
 * ## Why the endpoint is never rendered
 *
 * Most paid RPC providers put the key in the URL — a query parameter or a path
 * segment. `SOLANA_RPC_URL` is therefore a secret-bearing value, and the one
 * mistake that leaks it is printing it. `redactEndpoint` is the only function in
 * this repository permitted to turn an endpoint into text, and it discards the
 * query and every path segment. A log line naming `api.mainnet-beta.solana.com`
 * is safe because that host has no path and no query; a log line naming a provider
 * endpoint is not, so it renders as `https://host/<segment>`.
 *
 * ## Why header auth is optional and paired
 *
 * Some providers accept the key only as a header. The pair is read from the
 * environment and validated as a pair: a header name with no value, or a value
 * with no name, is a configuration mistake that would otherwise send an
 * unauthenticated request and report the resulting 401 as a network problem.
 */
/** The three clusters whose genesis hashes this repository has measured. */
export type Cluster = "mainnet-beta" | "devnet" | "testnet";

/**
 * Genesis hashes, measured by calling `getGenesisHash` on each public endpoint.
 *
 * These are public, immutable facts about the networks themselves — not secrets,
 * and not values this repository chose. They are the identity a declared cluster
 * is checked against.
 */
export const GENESIS_HASHES: Readonly<Record<Cluster, string>> = {
  "mainnet-beta": "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  devnet: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
  testnet: "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY",
};

/** The env names this module reads. Nothing else in the repository uses them. */
export const ENV_ENDPOINT = "SOLANA_RPC_URL";
export const ENV_AUTH_HEADER = "SOLANA_RPC_AUTH_HEADER";
export const ENV_AUTH_VALUE = "SOLANA_RPC_AUTH_VALUE";

export type HeaderAuth = { readonly name: string; readonly value: string };

export type RpcTarget = {
  readonly cluster: Cluster;
  /** Secret-bearing. Passed to `fetch`; never logged, never stored in an artifact. */
  readonly endpoint: string;
  readonly auth: HeaderAuth | null;
};

/**
 * The cluster a genesis hash names, or `null` when it names none of the three.
 *
 * This is the only function in the repository that turns a *measured* hash into a
 * cluster name. Everything else records what an operator declared. The difference
 * matters: a declared cluster is an input, and a measured hash is evidence, and a
 * check that compares a declaration to itself proves nothing.
 */
export function clusterOfGenesis(hash: unknown): Cluster | null {
  if (typeof hash !== "string") return null;
  const found = Object.entries(GENESIS_HASHES).find(([, known]) => known === hash);

  return found === undefined ? null : (found[0] as Cluster);
}

export type TargetRead =
  | { readonly ok: true; readonly target: RpcTarget }
  | { readonly ok: false; readonly detail: string };

/** True when `value` names a cluster this module knows a genesis hash for. */
export function isCluster(value: unknown): value is Cluster {
  return typeof value === "string" && Object.hasOwn(GENESIS_HASHES, value);
}

/**
 * Reads a target from an explicit cluster name plus an environment record.
 *
 * The environment is passed in rather than read from `process.env` so a test can
 * supply one without mutating global state, and so no module in this repository
 * has a hidden dependency on the ambient environment.
 */
export function readTarget(clusterInput: unknown, env: Readonly<Record<string, string | undefined>>): TargetRead {
  if (!isCluster(clusterInput)) {
    return { ok: false, detail: `cluster must be one of ${Object.keys(GENESIS_HASHES).join(", ")}` };
  }

  const endpoint = (env[ENV_ENDPOINT] ?? "").trim();
  if (endpoint === "") return { ok: false, detail: `${ENV_ENDPOINT} is not set` };
  if (!isHttpUrl(endpoint)) return { ok: false, detail: `${ENV_ENDPOINT} is not an http(s) URL` };

  const auth = readAuth(env);
  if (!auth.ok) return auth;

  return { ok: true, target: { cluster: clusterInput, endpoint, auth: auth.auth } };
}

/**
 * The optional auth header pair, validated as a pair.
 *
 * A value is not trimmed of internal spaces and never echoed in the failure
 * message: the message names which variable is wrong, never what it held.
 */
function readAuth(env: Readonly<Record<string, string | undefined>>): { readonly ok: true; readonly auth: HeaderAuth | null } | { readonly ok: false; readonly detail: string } {
  const name = (env[ENV_AUTH_HEADER] ?? "").trim();
  const value = (env[ENV_AUTH_VALUE] ?? "").trim();

  if (name === "" && value === "") return { ok: true, auth: null };
  if (name === "") return { ok: false, detail: `${ENV_AUTH_VALUE} is set but ${ENV_AUTH_HEADER} is not` };
  if (value === "") return { ok: false, detail: `${ENV_AUTH_HEADER} is set but ${ENV_AUTH_VALUE} is not` };

  return { ok: true, auth: { name, value } };
}

/**
 * The endpoint as text that is safe to log.
 *
 * The host survives because it is not the secret. The query is dropped entirely
 * and every path segment is replaced, because either can carry a key and a
 * redaction that keeps "just the first part" of a key is not a redaction.
 */
export function redactEndpoint(endpoint: string): string {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return "<unparseable-endpoint>";
  }

  const segments = url.pathname.split("/").filter((segment) => segment !== "");
  const path = segments.length === 0 ? "" : `/${segments.map(() => "<segment>").join("/")}`;
  const query = url.search === "" ? "" : "?<redacted>";

  return `${url.protocol}//${url.host}${path}${query}`;
}

/** The headers a request carries. The auth value appears here and nowhere else. */
export function requestHeaders(target: RpcTarget): Readonly<Record<string, string>> {
  const base: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  };
  if (target.auth === null) return base;

  return { ...base, [target.auth.name]: target.auth.value };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
