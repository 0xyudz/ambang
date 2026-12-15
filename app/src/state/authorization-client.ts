/**
 * The browser asks the server whether a pool may be simulated, and renders the answer.
 *
 * ## The defect this module closes
 *
 * The browser used to answer that question itself, by classifying against the raw committed
 * `registry.json`. The server answers it from the same file **after** merging the operator's
 * deployment policies, and those policies are never committed — the freshness policy in
 * particular arrives only through the environment. So the two answers differed for every
 * pool: the server said "granted" once an operator configured the policy, and the browser
 * said R36 and refused to send the request. A correctly configured deployment was
 * permanently unusable, and no operator setting could fix it.
 *
 * The fix is not to ship the merged registry here. It is to ask the server, which already
 * holds the policy, the trust anchor and the clock, and to render its answer. This module is
 * that question. It has no registry, no classifier and no clock: it cannot form an opinion
 * of its own, so it cannot disagree with the answer it is given.
 *
 * ## Why a failed request is not a refusal
 *
 * `ok: false` means *this browser could not obtain a decision* — a dead endpoint, a proxy
 * error, a truncated body. `ok: true` with a refused gate means *the server decided*. Those
 * are different facts with different remedies, and conflating them is how a product reports
 * an outage as "this pool is not authorized". So the failure kind is `unavailable` or
 * `network`, never `authorization`, and no rule id is invented for it.
 *
 * ## Why the answer is shape-checked rather than trusted
 *
 * Not because the server is untrusted — it is the authority — but because a response can
 * arrive from something that is *not* the server. A gate that does not have the shape
 * `RunGate` declares is reported as an unavailable service rather than rendered as a
 * decision, because a malformed body is not an authorization and must not become one.
 */
import type { Authorization, RunGate } from "../../../core/types/authorization.js";

/** Where the decision lives. Relative, so the app works from any origin. */
const AUTHORIZE_URL = "/api/simulation/authorize";

/** What the server needs to answer "may this pool be simulated with this model". */
export type AuthorizationRequest = {
  readonly pool: string;
  readonly date: string;
  readonly model: "cp" | "clmm";
};

/**
 * The body actually sent, which is the request in the run route's shape.
 *
 * The model travels inside `params` because that is where `POST /api/simulation/run` carries
 * it, and the decision route parses the same document. Two shapes for one field would mean two
 * parsers, and a caller could then be authorized for a model the run would reject — a second
 * opinion, which is the defect this whole change removes. Flattening it to the wire here keeps
 * the browser's own call sites readable without inventing a second wire contract.
 *
 * Note what is *not* here: no policy, no verdict, no clock. The payload is exactly the three
 * facts the question is about.
 */
function wireBody(request: AuthorizationRequest): string {
  return JSON.stringify({
    pool: request.pool,
    date: request.date,
    params: { model: request.model },
  });
}

/**
 * The server's decision, or the reason this browser could not obtain one.
 *
 * The two `ok: false` kinds are deliberately *not* called refusals: nothing refused the
 * pool, the question did not reach the authority.
 */
export type AuthorizationOutcome =
  | { readonly ok: true; readonly gate: RunGate }
  | {
      readonly ok: false;
      /** `unavailable` — the deployment has no service or answered nonsense. */
      readonly kind: "unavailable" | "network" | "request";
      readonly message: string;
    };

export async function requestAuthorization(
  request: AuthorizationRequest,
): Promise<AuthorizationOutcome> {
  let response: Response;

  try {
    response = await fetch(AUTHORIZE_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: wireBody(request),
      cache: "no-store",
    });
  } catch {
    return { ok: false, kind: "network", message: "Could not reach the authorization service." };
  }

  const body = await parse(response);

  if (response.ok) return decisionFrom(body);

  return failureOf(response.status, body);
}

/**
 * A 2xx carrying a decision.
 *
 * A 2xx that carries something else is *not* a decision. The route is the only thing expected
 * at this address, but a static-only deployment answers a rewritten page, and rendering that
 * as "granted" would be the worst possible reading of an outage.
 */
function decisionFrom(body: unknown): AuthorizationOutcome {
  if (!isRecord(body) || body.ok !== true) {
    return {
      ok: false,
      kind: "unavailable",
      message: "The authorization service answered with something that is not a decision.",
    };
  }

  const gate = readGate(body.data);
  if (gate === null) {
    return {
      ok: false,
      kind: "unavailable",
      message: "The authorization service returned a decision this build cannot read.",
    };
  }

  return { ok: true, gate };
}

/**
 * The decision, or `null` when the value is not one.
 *
 * Both variants are checked structurally. A `{ ok: true }` with no authorization, or a
 * `{ ok: false }` with no rule, would otherwise reach `requireRun` and the refusal sentences
 * as a value with missing fields — a decision that says nothing.
 */
function readGate(value: unknown): RunGate | null {
  if (!isRecord(value)) return null;
  if (value.ok === true) return readGrant(value);
  if (value.ok === false) return readRefused(value);

  return null;
}

/** A `{ ok: true }` gate, or `null` when it carries no usable authorization. */
function readGrant(value: Record<string, unknown>): RunGate | null {
  const authorization = value.authorization;
  if (!isRecord(authorization)) return null;
  if (typeof authorization.mechanismId !== "string") return null;
  if (typeof authorization.family !== "string") return null;

  return { ok: true, authorization: authorization as unknown as Authorization };
}

/** A `{ ok: false }` gate, or `null` when it names no rule. */
function readRefused(value: Record<string, unknown>): RunGate | null {
  if (typeof value.rule !== "string" || typeof value.reason !== "string") return null;

  return { ok: false, rule: value.rule, reason: value.reason };
}

/**
 * A non-2xx answer, mapped to why the browser could not get a decision.
 *
 * The server's own sentence is used when it sent one, because it names the rule and the
 * reason. When it did not, the failure is about this deployment or this connection — never
 * about the pool — so the kind says so and no rule id is produced.
 */
function failureOf(status: number, body: unknown): AuthorizationOutcome {
  const refusal = readRefusal(body);

  if (refusal !== null && refusal.kind === "request") {
    return { ok: false, kind: "request", message: refusal.reason };
  }

  if (refusal !== null) return { ok: false, kind: "unavailable", message: refusal.reason };

  if (status === 404) {
    return {
      ok: false,
      kind: "unavailable",
      message:
        "This build has no authorization service, so no run can be authorized. " +
        "The snapshots and the offline verifier are still available.",
    };
  }

  return {
    ok: false,
    kind: status === 503 ? "unavailable" : "network",
    message: `The authorization service could not answer (HTTP ${status}).`,
  };
}

function readRefusal(
  body: unknown,
): { readonly kind: string; readonly reason: string } | null {
  if (!isRecord(body) || body.ok !== false || !isRecord(body.refusal)) return null;

  const { kind, reason } = body.refusal;
  if (typeof kind !== "string" || typeof reason !== "string") return null;

  return { kind, reason };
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
