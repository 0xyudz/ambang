/**
 * The browser's only door to an authorized simulation.
 *
 * ## Why the browser no longer runs the use case
 *
 * Until this module existed, `useRunSimulation` called `runSimulation` directly:
 * the page read the snapshot, read the registry, computed the gate, ran the
 * engine and minted the receipt. All of that is correct code, and none of it was
 * a boundary, because it ran in the same process as the party it was meant to
 * constrain. A reader with devtools could call `simulate` and `buildIssuanceReceipt`
 * themselves and obtain a receipt that looked exactly like an authorized one.
 *
 * The decision now happens in `application/simulation-api/`, on the server. This
 * module posts a pool, a date and eight numbers, and renders what comes back. It
 * has no way to mint a receipt, because receipt minting is not reachable from
 * here — see the architecture check that forbids `app/` from importing the
 * receipt builder or the use case.
 *
 * ## Why the page still computes a gate
 *
 * So a reader is told "this pool is not authorized" before a request is sent,
 * and so the Planner can disable its Run button while the form is incomplete.
 * That gate is a *courtesy*: it decides whether to ask, not what the answer is.
 * The server recomputes it from committed evidence and its own clock, and its
 * answer is the one in the receipt.
 *
 * ## Why the response is shape-checked rather than trusted
 *
 * Not because the server is untrusted — it is the authority — but because a
 * response can arrive from something that is *not* the server: a proxy error
 * page, a static deployment with no function, a truncated body. Rendering those
 * as a result would put numbers on screen that no engine produced. So the body is
 * validated and a mismatch becomes a sentence.
 *
 * ## Why `cache: "no-store"` is repeated here
 *
 * The server sends `no-store`. Repeating it means a service worker or an
 * intermediary cannot hand back a previous run's authorization, which is
 * time-dependent by construction: the gate reads `asOf` from the clock.
 */
import { isSnapshot } from "./snapshot-shape.js";
import type { Receipt } from "../../../application/build-receipt.js";
import type { SimParams } from "../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

/** Where the boundary lives. Relative, so the app works from any origin. */
const RUN_URL = "/api/simulation/run";

/** A run that happened, exactly as the server authorized and executed it. */
export type AuthorizedRun = {
  readonly output: SimulateOutput;
  readonly receipt: Receipt;
  readonly snapshot: Snapshot;
};

/**
 * Why a run did not happen, in the shapes a screen words differently.
 *
 * These mirror the server's refusal kinds. `unavailable` is separate because it
 * is the one failure about this deployment rather than about the pool or the
 * request: a static-only build answers it for every call, and a reader needs to
 * know that no amount of retrying will help.
 */
export type RunFailureKind =
  | "request"
  | "authorization"
  | "snapshot"
  | "unavailable"
  | "network";

/** One outcome: the authorized run, or a sentence and the kind of refusal. */
export type RunOutcome =
  | { readonly ok: true; readonly run: AuthorizedRun }
  | {
      readonly ok: false;
      readonly kind: RunFailureKind;
      readonly message: string;
      /** The rule that refused, when the refusal came from the authorization chain. */
      readonly rule?: string;
    };

/** What the page has to know to ask the question at all. */
export type RunRequest = {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
};

export async function requestRun(request: RunRequest): Promise<RunOutcome> {
  let response: Response;

  try {
    response = await fetch(RUN_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(request),
      cache: "no-store",
    });
  } catch {
    return { ok: false, kind: "network", message: "Could not reach the simulation service." };
  }

  const body = await parse(response);

  if (response.ok) return verified(body);

  return refused(response.status, body);
}

/**
 * A 2xx is not yet a result.
 *
 * The route is the only thing expected at this address, but a deployment can
 * answer 200 with something that is not a run — an HTML fallback, a rewritten
 * page. The payload is checked for the three values the page renders, and a body
 * that is not one of them is reported as `unavailable` rather than as a defect in
 * the pool.
 *
 * Split into two steps so each reads as one question: does the envelope carry a
 * run, and is that run complete. A single function checking both would nest the
 * checks and hide which of them failed.
 */
function verified(body: unknown): RunOutcome {
  if (!isRecord(body) || body.ok !== true || !isRecord(body.data)) {
    return incomplete("The simulation service answered with something that is not a run result.");
  }

  return completeRun(body.data);
}

/** Whether an envelope's `data` is a run this page can render. */
function completeRun(data: Record<string, unknown>): RunOutcome {
  const { output, receipt, snapshot } = data;

  if (!isRecord(output) || !isRecord(receipt) || !isSnapshot(snapshot)) {
    return incomplete("The simulation service answered with an incomplete run result.");
  }

  if (typeof receipt.resultHash !== "string" || typeof receipt.schema !== "string") {
    return incomplete(
      "The simulation service returned a receipt without a hash, so it cannot be verified.",
    );
  }

  return {
    ok: true,
    run: { output: output as SimulateOutput, receipt: receipt as Receipt, snapshot },
  };
}

/** A 2xx that carried no usable run. */
function incomplete(message: string): RunOutcome {
  return { ok: false, kind: "unavailable", message };
}

/**
 * Maps a failed status to a sentence, using the server's own words when it sent
 * any. The server writes those sentences; they name the rule and the reason, and
 * replacing them with a generic line would throw away the only actionable part.
 */
function refused(status: number, body: unknown): RunOutcome {
  const refusal = readRefusal(body);

  if (refusal !== null) {
    return {
      ok: false,
      kind: kindOf(refusal.kind, status),
      message: refusal.reason,
      ...(refusal.rule === undefined ? {} : { rule: refusal.rule }),
    };
  }

  if (status === 404) {
    // No function at this address: the deployment is static-only.
    return {
      ok: false,
      kind: "unavailable",
      message:
        "This build has no simulation service, so a run cannot be authorized. " +
        "The snapshots and the offline verifier are still available.",
    };
  }

  return {
    ok: false,
    kind: status === 503 ? "unavailable" : "network",
    message: `The simulation service refused this run (HTTP ${status}).`,
  };
}

type WireRefusal = { readonly kind: string; readonly rule?: string; readonly reason: string };

function readRefusal(body: unknown): WireRefusal | null {
  if (!isRecord(body) || body.ok !== false || !isRecord(body.refusal)) return null;

  const { kind, rule, reason } = body.refusal;

  if (typeof kind !== "string" || typeof reason !== "string") return null;

  return typeof rule === "string" ? { kind, rule, reason } : { kind, reason };
}

/**
 * The server's kind, narrowed to the union the page knows.
 *
 * An unrecognised kind is treated as `unavailable` rather than as a request
 * error: the safe reading of "the server said something this build does not
 * understand" is that this build cannot run, not that the reader asked wrong.
 */
function kindOf(kind: string, status: number): RunFailureKind {
  if (kind === "request" || kind === "authorization" || kind === "snapshot") return kind;
  if (status === 503) return "unavailable";

  return "unavailable";
}

async function parse(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
