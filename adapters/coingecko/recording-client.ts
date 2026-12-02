/**
 * An `ApiClient` that remembers what it was asked and what came back.
 *
 * Provenance has to be recorded where the request is made, not reconstructed
 * afterwards from what the caller thinks it sent. The difference matters: the
 * paging loop picks `before_timestamp` itself, and a builder that guessed it
 * would write a provenance list that is plausible and wrong.
 *
 * So this is a decorator. `build-snapshot` wraps the real client once and then
 * uses the wrapper for every call, which means a new endpoint added later is
 * recorded without anyone remembering to record it.
 *
 * ## One entry per logical call, not per HTTP attempt
 *
 * The client retries a 429/5xx once. Two HTTP attempts that end in one result
 * are one entry, carrying the final status. Recording attempts separately would
 * imply the snapshot consumed more quota than it did, and Coingecko charges
 * nothing for a failed request.
 *
 * ## What is deliberately not recorded
 *
 * The API key. It travels in a header and this module never sees it — the
 * params object is all that is captured, and `buildUrl` already drops a key
 * passed as a query parameter.
 */
import type { ApiClient, ApiResult, QueryParams } from "./client.js";
import type { Provenance } from "../../core/types/snapshot.js";

export type RecordingClient = {
  /** Use this for every call. The inner client is not exposed on purpose. */
  readonly client: ApiClient;
  /** Every call made through `client`, in the order they completed. */
  readonly calls: () => readonly Provenance[];
};

export function createRecordingClient(inner: ApiClient, now: () => string): RecordingClient {
  const calls: Provenance[] = [];

  const client: ApiClient = {
    get<T>(path: string, params?: QueryParams): Promise<ApiResult<T>> {
      return inner.get<T>(path, params).then((result: ApiResult<T>) => {
        // Stamped on arrival rather than on departure: the interesting moment is
        // when the data existed, and a slow request would otherwise claim to
        // have been fetched before it was.
        calls.push({ path, params: normalizeParams(params), fetchedAt: now(), status: result.status });
        return result;
      });
    },
  };

  return { client, calls: () => calls };
}

/**
 * Drops `undefined` values and keeps the rest exactly as sent.
 *
 * `undefined` means "not sent", so recording it as a key would describe a
 * request that was never made. Booleans stay booleans for the same reason:
 * `include_empty_intervals: false` and `"false"` are different claims.
 */
function normalizeParams(params: QueryParams | undefined): Record<string, string | number | boolean> {
  const recorded: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined) continue;
    recorded[key] = value;
  }
  return recorded;
}
