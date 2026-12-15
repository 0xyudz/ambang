/**
 * The HTTP boundary to Coingecko's Pro API.
 *
 * Returns a result object instead of throwing, because a single failed pool must
 * not abort a whole snapshot run. The caller decides whether a failure is fatal;
 * this module only reports what happened.
 *
 * Authentication is the `x-cg-pro-api-key` header, never the query string.
 * Coingecko documents both, and explicitly warns that query-string keys leak
 * into logs, proxy caches and browser history. So the key travels in a header,
 * and `buildUrl` additionally strips `x_cg_pro_api_key` if a caller passes it —
 * a defensive measure against the one mistake that would silently expose it.
 *
 * Retry policy, and the reason for each branch:
 *
 *   429         wait, retry once. Rate limiting is transient by definition.
 *   5xx         wait, retry once. A server fault may clear; a second one will not.
 *   other 4xx   no retry. A 401 will not fix itself, and every request counts
 *               against the per-minute limit even when it fails.
 *   network     wait, retry once. A dropped connection is the transient case
 *               the retry exists for.
 *   timeout     wait, retry once. The same reasoning as a dropped connection:
 *               a deadline that expired says nothing about the next attempt.
 *
 * A failed request does not consume a monthly credit (Coingecko only deducts on
 * 200), but it does consume rate-limit budget, so the retry is bounded to one.
 *
 * ## What Phase 4 added, and why it is all optional
 *
 * `timeoutMs` gives a request a deadline, which the browser-facing foundation
 * needs because a hung socket is otherwise indistinguishable from a slow pool.
 * `errorKind` and `retryAfterMs` let a caller tell a timeout from a dropped
 * connection from a spent quota without pattern-matching on prose. Every one of
 * them is optional on the type so the existing callers and the test doubles that
 * construct `ApiResult` literals keep compiling unchanged — the additions widen
 * what a caller may read, not what a caller must supply.
 */
import type { ApiErrorKind } from "./http-failure.js";
import {
  NETWORK_FAILURE_STATUS,
  describeFailure,
  httpErrorKind,
  readRetryAfterMs,
} from "./http-failure.js";
import { readProviderError } from "./provider-error.js";
import type { ProviderError } from "./provider-error.js";
import { startDeadline } from "./timeout.js";

export type ApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | {
      readonly ok: false;
      readonly status: number;
      readonly error: string;
      /**
       * Which failure this is. Set by this client on every failure it produces.
       *
       * Optional because a stub may build a failure literal; a real caller can
       * rely on it being present. `http-failure.ts` explains why the four kinds
       * are worth distinguishing.
       */
      readonly errorKind?: ApiErrorKind;
      /**
       * CoinGecko's own `error_code` and `error_message`, when the body carried them.
       *
       * This is the only field that separates a plan limit from a bad key: both are
       * a `401`, and the documented codes (`10005` vs `10010`/`10011`) are the whole
       * difference. `null` when the body named no code — a proxy page, an empty body,
       * or a transport failure — which is a different finding from a code this
       * repository does not recognise.
       */
      readonly providerError?: ProviderError | null;
      /** The server's own back-off hint, when it sent one. `null` when it did not. */
      readonly retryAfterMs?: number | null;
    };

export type QueryParams = Readonly<Record<string, string | number | boolean | undefined>>;

export type ApiClient = {
  readonly get: <T>(path: string, params?: QueryParams) => Promise<ApiResult<T>>;
};

export type ClientOptions = {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly limiter: { readonly take: () => Promise<void> };
  readonly fetchImpl: typeof fetch;
  readonly sleep: (ms: number) => Promise<void>;
  /** Per-request deadline. Absent means no deadline, which is the pre-Phase-4 behaviour. */
  readonly timeoutMs?: number;
};

const AUTH_HEADER = "x-cg-pro-api-key";
const RETRY_DELAY_MS = 2_000;

type Attempt = {
  readonly status: number;
  readonly text: string;
  readonly timedOut: boolean;
  readonly retryAfterMs: number | null;
};

export function createClient(options: ClientOptions): ApiClient {
  return {
    get<T>(path: string, params?: QueryParams): Promise<ApiResult<T>> {
      return request<T>(options, path, params ?? {});
    },
  };
}

async function request<T>(
  options: ClientOptions,
  path: string,
  params: QueryParams,
): Promise<ApiResult<T>> {
  const url = buildUrl(options.baseUrl, path, params);
  const first = await attempt(options, url);

  if (!isRetryable(first)) return interpret<T>(first);

  await options.sleep(first.retryAfterMs ?? RETRY_DELAY_MS);
  const second = await attempt(options, url);
  return interpret<T>(second);
}

/**
 * Builds the URL. The key is never added here; it goes in a header.
 *
 * `x_cg_pro_api_key` is dropped rather than forwarded. If it reached the URL it
 * would be recorded by every proxy and log along the way, and the mistake would
 * be invisible in the code that made it.
 */
export function buildUrl(baseUrl: string, path: string, params: QueryParams): string {
  const url = new URL(path.replace(/^\//, ""), ensureTrailingSlash(baseUrl));
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    if (key === "x_cg_pro_api_key") continue;
    query.set(key, String(value));
  }

  const serialized = query.toString();
  if (serialized !== "") url.search = serialized;
  return url.toString();
}

function ensureTrailingSlash(baseUrl: string): string {
  return baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
}

async function attempt(options: ClientOptions, url: string): Promise<Attempt> {
  // A quota abort is not an HTTP failure to be retried or reported as a status.
  // It propagates so the caller stops the run instead of retrying a request it
  // is not allowed to make.
  await options.limiter.take();

  const deadline = startDeadline(options.timeoutMs);

  try {
    const response = await options.fetchImpl(url, {
      method: "GET",
      headers: { [AUTH_HEADER]: options.apiKey, accept: "application/json" },
      signal: deadline.signal,
    });
    return {
      status: response.status,
      text: await response.text(),
      timedOut: false,
      retryAfterMs: readRetryAfterMs(response),
    };
  } catch (error) {
    return {
      status: NETWORK_FAILURE_STATUS,
      text: error instanceof Error ? error.message : String(error),
      // An abort this module caused is a timeout; anything else is a network
      // fault. The two are reported differently because only one of them says
      // the request was ever answered.
      timedOut: deadline.expired(),
      retryAfterMs: null,
    };
  } finally {
    deadline.cancel();
  }
}

function isRetryable(attempted: Attempt): boolean {
  if (attempted.timedOut) return true;
  const { status } = attempted;
  return status === NETWORK_FAILURE_STATUS || status === 429 || status >= 500;
}

function interpret<T>(attempted: Attempt): ApiResult<T> {
  if (attempted.timedOut) {
    return failure<T>(attempted, "timeout");
  }

  if (attempted.status < 200 || attempted.status >= 300) {
    return failure<T>(attempted, httpErrorKind(attempted.status));
  }

  try {
    return { ok: true, status: attempted.status, data: JSON.parse(attempted.text) as T };
  } catch {
    // Not JSON. Report a preview of the raw body rather than "invalid JSON",
    // which would hide a proxy error page or an HTML maintenance notice.
    return failure<T>(attempted, "not-json");
  }
}

function failure<T>(attempted: Attempt, kind: ApiErrorKind): ApiResult<T> {
  return {
    ok: false,
    status: attempted.status,
    error: describeFailure(attempted.status, attempted.text, kind),
    errorKind: kind,
    // Only an HTTP failure has a provider body worth parsing. A timeout or a dropped
    // connection produced no body, and reading one would be reading a diagnostic
    // string as if it were JSON.
    providerError: kind === "http" || kind === "not-json" ? readProviderError(attempted.text) : null,
    retryAfterMs: attempted.retryAfterMs,
  };
}
