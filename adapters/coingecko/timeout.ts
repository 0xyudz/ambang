/**
 * A request deadline that can be told apart from a network failure.
 *
 * ## Why not `AbortSignal.timeout`
 *
 * `AbortSignal.timeout(ms)` is one line and it throws a `TimeoutError` — but it
 * also fires even when the caller aborted for another reason, and the abort
 * reason is not available on every runtime the repo is run on. A `boolean` flag
 * this module owns is the difference between "we gave up waiting" and "the
 * connection dropped", which `http-failure.ts` reports as different findings.
 *
 * ## Why the timer is cleared in `finally`
 *
 * An un-cleared `setTimeout` keeps the Node event loop alive. A snapshot run that
 * made two hundred requests would hold two hundred timers and then sit idle
 * until the last one expired — measured as a script that finished its work and
 * refused to exit. Clearing on every path is the fix.
 *
 * ## Why `undefined` is a valid return
 *
 * With no `timeoutMs` configured the signal is `undefined`, which `fetch` treats
 * as "no deadline". That keeps the pre-Phase-4 behaviour for every existing
 * caller without a branch at the call site.
 */

export type Deadline = {
  /** Pass to `fetch`. `undefined` when no deadline was configured. */
  readonly signal: AbortSignal | undefined;
  /** True when this deadline is what aborted the request. */
  readonly expired: () => boolean;
  /** Clears the timer. Safe to call more than once. */
  readonly cancel: () => void;
};

/**
 * Starts a deadline, or returns an inert one when `timeoutMs` is absent.
 *
 * `setTimeout` is used rather than `AbortSignal.timeout` for the reason in the
 * header, and the timer is `unref`-ed where available so a pending request
 * cannot by itself keep a script alive.
 */
export function startDeadline(timeoutMs: number | undefined): Deadline {
  if (timeoutMs === undefined || timeoutMs <= 0) return INERT;

  const controller = new AbortController();
  let didExpire = false;

  const timer = setTimeout(() => {
    didExpire = true;
    controller.abort();
  }, timeoutMs);

  // Node returns a `Timeout`; the DOM returns a number. Only the former has it.
  unrefIfPossible(timer);

  return {
    signal: controller.signal,
    expired: () => didExpire,
    cancel: () => {
      clearTimeout(timer);
    },
  };
}

const INERT: Deadline = {
  signal: undefined,
  expired: () => false,
  cancel: () => undefined,
};

function unrefIfPossible(timer: ReturnType<typeof setTimeout>): void {
  const maybe = timer as unknown as { readonly unref?: () => void };
  if (typeof maybe.unref === "function") maybe.unref();
}
