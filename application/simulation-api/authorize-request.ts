/**
 * Parsing a decision request: the pool, the date, and the model the caller would ask to run.
 *
 * ## Why this is not `parseRunRequest`
 *
 * The Planner asks "may this pool be simulated" while the form is still being filled in, so the
 * seven numbers do not exist yet — and they would not change the answer: §7.2 compares the
 * requested *model* against the authorized family and reads nothing else. Requiring them here
 * would make the configure step invent values to ask a question that depends on none of them,
 * which is the defect `gateFor`'s `{ model }` parameter was built to avoid.
 *
 * ## Why the body carries the model inside `params`
 *
 * Because that is where `POST /api/simulation/run` carries it. Two wire shapes for one field would
 * mean two parsers, and a caller could then be authorized for a model the run would reject — a
 * second opinion, which is the whole defect this change removes. The browser flattens its own
 * request into this shape in `authorization-client.ts`; the wire has one contract.
 *
 * ## Why the forbidden-key scan is shared rather than skipped
 *
 * A decision request is still a request, and a body carrying `authorization` or `freshnessPolicy`
 * is probing for the same bypass whether it asks for a decision or a run. `forbiddenKeyIn` is one
 * function so the two routes cannot diverge on what they refuse.
 */
import { dateOf, forbiddenKeyIn, isRecord, poolOf } from "./request-shape.js";

/** A decision request that passed every structural check. */
export type ParsedAuthorizeRequest = {
  readonly pool: string;
  readonly date: string;
  readonly params: { readonly model: "cp" | "clmm" };
};

export type AuthorizeParseOutcome =
  | { readonly ok: true; readonly request: ParsedAuthorizeRequest }
  | { readonly ok: false; readonly reason: string };

export function parseAuthorizeRequest(body: unknown): AuthorizeParseOutcome {
  if (!isRecord(body)) return no("The request body must be a JSON object.");

  const forbidden = forbiddenKeyIn(body);
  if (forbidden !== null) return no(forbidden);

  const pool = poolOf(body);
  if (!pool.ok) return no(pool.reason);

  const date = dateOf(body);
  if (!date.ok) return no(date.reason);

  const model = modelOf(body);
  if (model === null) return no('params.model must be "cp" or "clmm".');

  return { ok: true, request: { pool: pool.pool, date: date.date, params: { model } } };
}

/** The requested model, or `null` when the body does not name one this build can run. */
function modelOf(body: Readonly<Record<string, unknown>>): "cp" | "clmm" | null {
  const params = body.params;
  if (!isRecord(params)) return null;

  const model = params.model;
  if (model === "cp" || model === "clmm") return model;

  return null;
}

function no(reason: string): AuthorizeParseOutcome {
  return { ok: false, reason };
}
