/**
 * How the simulation boundary words a failure, in one place for both of its routes.
 *
 * ## Why this is a module and not a private function in `handler.ts`
 *
 * `POST /api/simulation/run` and `POST /api/simulation/authorize` are two answers to the same
 * question about the same evidence. If each wrote its own refusal shape, a screen that asked
 * for a decision and a screen that asked for a run could describe one refusal two ways — the
 * exact drift this repository treats as a defect. The kind vocabulary, the status map and the
 * sentence wording therefore live here, and each route decides only what to do with the answer.
 *
 * ## Why refusals carry a machine-readable kind
 *
 * A refusal is not one thing. A malformed body is the caller's mistake, an unauthorized pool
 * is a statement about Ambang's evidence, and a missing snapshot is a stale link. They need
 * different statuses and different sentences, and a reader of the response — a screen, a log, a
 * test — must be able to tell them apart without parsing prose. So every refusal carries a
 * `kind` and, where one exists, the rule id that produced it.
 *
 * ## Why nothing here is logged
 *
 * The response already says what happened, and an exception message can quote a path or a
 * value. A failure worth investigating is reported by the sentence and the rule, not by a dump.
 */
import { SimulationRefused } from "../simulation-refused.js";

/** Why a run did not happen. One of these is on every refusal. */
export type RefusalKind =
  /** The request was not a well-formed run request. */
  | "request"
  /** The server could not authorize: no evidence, expired evidence, a refusal rule. */
  | "authorization"
  /** The snapshot could not be read, parsed, or did not match its own hash. */
  | "snapshot"
  /** This deployment is not configured to run simulations at all. */
  | "configuration"
  /** Something outside the mapped paths broke. */
  | "internal";

export type SimulationResponse = {
  readonly status: number;
  readonly body: string;
};

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  // A result is a computation over committed data, but the authorization inside it is
  // time-dependent. Caching it would let a shared cache serve a run — or a decision — whose
  // evidence has since expired.
  "cache-control": "no-store, max-age=0",
  "cross-origin-resource-policy": "same-origin",
  "x-content-type-options": "nosniff",
};

/** The status each refusal kind is answered with. */
const STATUS: Readonly<Record<RefusalKind, number>> = {
  request: 400,
  authorization: 403,
  snapshot: 422,
  configuration: 503,
  internal: 500,
};

/** A refusal body, as it goes on the wire. */
export type RefusalBody = {
  readonly ok: false;
  readonly refusal: {
    readonly kind: RefusalKind;
    readonly rule?: string;
    readonly reason: string;
  };
};

/** Serializes `body`, inferring the status from a refusal when none is given. */
export function respond(body: unknown, status?: number, extra: Record<string, string> = {}): Response {
  const resolved = status ?? statusOf(body);

  return new Response(JSON.stringify(body), {
    status: resolved,
    headers: { ...HEADERS, ...extra },
  });
}

/** A refusal with an explicit kind and reason, and the status that kind implies. */
export function refusalResponse(
  kind: RefusalKind,
  reason: string,
  status?: number,
  extra: Record<string, string> = {},
): Response {
  return respond({ ok: false, refusal: { kind, reason } }, status ?? STATUS[kind], extra);
}

/**
 * Turns a thrown value into the refusal it actually is.
 *
 * `SimulationRefused` is the authorization chain speaking, and it carries the rule id, so it
 * is passed through verbatim. Everything else came from reading a snapshot — a missing file,
 * unparseable JSON, a hash that does not match — and is a `snapshot` refusal, because the
 * caller asked for a snapshot this deployment cannot produce.
 *
 * The final branch is deliberately a fixed sentence. An arbitrary exception message is not
 * allowed to become the body: it can quote a filesystem path, and a path is a deployment
 * detail.
 */
export function toRefusal(error: unknown): RefusalBody {
  if (error instanceof SimulationRefused) {
    return { ok: false, refusal: { kind: "authorization", rule: error.rule, reason: error.message } };
  }

  if (error instanceof RangeError || error instanceof Error) {
    return {
      ok: false,
      refusal: { kind: "snapshot", reason: describeSnapshotProblem(error) },
    };
  }

  return { ok: false, refusal: { kind: "internal", reason: "The simulation failed." } };
}

/**
 * A snapshot problem, worded for a reader.
 *
 * `readSnapshot` and `snapshotFilePath` already write sentences naming the file and the
 * reason, so they are used as-is. The one exception is an error with no message at all, which
 * would otherwise render as an empty refusal.
 */
function describeSnapshotProblem(error: Error): string {
  const message = error.message.trim();
  if (message === "") {
    return "The snapshot for this pool and date could not be read.";
  }

  return message;
}

function statusOf(body: unknown): number {
  if (!isRefusal(body)) return 200;

  return STATUS[body.refusal.kind];
}

function isRefusal(value: unknown): value is RefusalBody {
  if (typeof value !== "object" || value === null) return false;

  const { ok } = value as { ok?: unknown };

  return ok === false;
}
