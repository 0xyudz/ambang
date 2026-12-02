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
 *
 * A failed request does not consume a monthly credit (Coingecko only deducts on
 * 200), but it does consume rate-limit budget, so the retry is bounded to one.
 */

export type ApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | { readonly ok: false; readonly status: number; readonly error: string };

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
};

const AUTH_HEADER = "x-cg-pro-api-key";
const RETRY_DELAY_MS = 2_000;
const BODY_PREVIEW_CHARS = 200;
/** Status used for a request that never produced an HTTP response. */
const NETWORK_FAILURE_STATUS = 0;

type Attempt = { readonly status: number; readonly text: string };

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

  if (!isRetryable(first.status)) return interpret<T>(first);

  await options.sleep(RETRY_DELAY_MS);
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

  try {
    const response = await options.fetchImpl(url, {
      method: "GET",
      headers: { [AUTH_HEADER]: options.apiKey, accept: "application/json" },
    });
    return { status: response.status, text: await response.text() };
  } catch (error) {
    return {
      status: NETWORK_FAILURE_STATUS,
      text: error instanceof Error ? error.message : String(error),
    };
  }
}

function isRetryable(status: number): boolean {
  return status === NETWORK_FAILURE_STATUS || status === 429 || status >= 500;
}

function interpret<T>(attempted: Attempt): ApiResult<T> {
  if (attempted.status < 200 || attempted.status >= 300) {
    return { ok: false, status: attempted.status, error: describeFailure(attempted) };
  }

  try {
    return { ok: true, status: attempted.status, data: JSON.parse(attempted.text) as T };
  } catch {
    // Not JSON. Report a preview of the raw body rather than "invalid JSON",
    // which would hide a proxy error page or an HTML maintenance notice.
    return {
      ok: false,
      status: attempted.status,
      error: `response was not JSON: ${attempted.text.slice(0, BODY_PREVIEW_CHARS)}`,
    };
  }
}

function describeFailure(attempted: Attempt): string {
  const body = attempted.text.slice(0, BODY_PREVIEW_CHARS);
  if (attempted.status === NETWORK_FAILURE_STATUS) return `network error: ${body}`;
  return body === "" ? `HTTP ${attempted.status}` : `HTTP ${attempted.status}: ${body}`;
}
