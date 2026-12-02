# Session 6 â€” Coingecko client and rate limiter

Read: `docs/brief/02-architecture.md` and `docs/brief/05-delivery.md` section 1.

Create four files:

```
adapters/coingecko/rate-limit.ts
adapters/coingecko/client.ts
tests/unit/adapters/rate-limit.test.ts
tests/integration/adapters/client.test.ts
```

This session is I/O only. No endpoints yet, no mapping, no business logic.

## `rate-limit.ts`

A token bucket plus a call counter. No dependency, no timers library.

```ts
export type RateLimiter = {
  readonly take: () => Promise<void>;
  readonly count: () => number;
};

export function createRateLimiter(opts: {
  readonly requestsPerSecond: number;
  readonly maxCalls: number;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}): RateLimiter;
```

Why `now` and `sleep` are injected: it makes the limiter testable without real waiting.
This is an adapter, so it may use timers, but the tests must not actually sleep 200ms
thirty times.

Behaviour:

- `take()` resolves when a slot is available, throwing `QuotaExceededError` once
  `maxCalls` is reached.
- Never exceeds `requestsPerSecond` measured over any one-second window.
- `count()` returns calls consumed so far.

The error:

```ts
export class QuotaExceededError extends Error {
  constructor(readonly maxCalls: number);
}
```

Message: `Quota exceeded: 400 calls in this run. Aborting rather than burning the monthly limit.`

## `client.ts`

```ts
export type ApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | { readonly ok: false; readonly status: number; readonly error: string };

export function createClient(opts: {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly limiter: RateLimiter;
  readonly fetchImpl: typeof fetch;
  readonly sleep: (ms: number) => Promise<void>;
}): {
  readonly get: <T>(path: string, params?: Record<string, string | number | boolean>) => Promise<ApiResult<T>>;
};
```

`fetchImpl` is injected so the integration test can use a stub and so nothing in the module
reaches for a global.

Behaviour:

- Header `x-cg-pro-api-key`. Never put the key in the query string â€” it ends up in logs.
- On 429: wait 2,000ms, retry **once**. If the retry also 429s, return `ok: false` with
  status 429.
- On 5xx: retry once with the same 2,000ms wait. Return the failure if it repeats.
- On any other non-2xx: return `ok: false` immediately. Do not retry â€” every 4xx counts
  against the monthly quota, and a 401 will not fix itself.
- Parse JSON. If the body is not JSON, return `ok: false` with the first 200 characters of
  the raw body.
- Build the query string with `URLSearchParams`, skipping `undefined` values.
- Never log the key. If you log the URL at all, redact `x-cg-pro-api-key` and any
  `x_cg_pro_api_key` query param.

Return a result object rather than throwing. The caller decides whether a failure is fatal.
That is what lets the snapshot builder record "this pool failed" instead of aborting the
whole run.

## Tests

`rate-limit.test.ts` â€” with a fake clock and a fake sleep:

- 10 takes at 5 rps consume at least 2,000ms of fake time in total.
- The 401st take throws `QuotaExceededError` when `maxCalls` is 400.
- `count()` matches the number of successful takes.
- Concurrent `take()` calls do not exceed the rate.

`client.test.ts` â€” with a stub `fetchImpl`:

- A 200 returns `ok: true` and the parsed body.
- A 401 returns `ok: false`, status 401, and **does not retry** (assert the stub was called
  once).
- A 429 then 200 returns `ok: true` and the stub was called twice.
- A 500 then 500 returns `ok: false` and the stub was called twice.
- The auth header is present and the key never appears in the URL.

## Do not

- Do not import `core/` here yet. There is nothing to map to.
- Do not add `axios`, `p-limit`, `bottleneck`, or any HTTP or rate-limit package.
- Do not read `process.env` inside `client.ts`. The key is passed in by the caller, which is
  a script. Adapters stay environment-agnostic.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output.

Suggested commit: `session-6: Coingecko HTTP client with rate limiting and retry policy`
