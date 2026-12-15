/**
 * Parsing one simulation *run* request off the wire.
 *
 * ## Why this validates types and not bounds
 *
 * The engine already clamps every parameter against `config.clamps` and throws a `ClampError`
 * naming the bound. Re-checking the bounds here would be a second copy of numbers that live in
 * one file, and the copy is the one that goes stale — the exact failure this repository keeps
 * designing out. So this module answers only the question the engine cannot: *are these the right
 * kinds of values at all?* A JSON body can carry `"10"` where a number belongs, and `"10"`
 * reaching the engine would produce arithmetic on a string.
 *
 * ## Where the shared checks live
 *
 * `request-shape.ts` holds what both routes must agree on — the pool and date checks and the scan
 * for caller-supplied verdicts and deployment policies. `authorize-request.ts` holds the decision
 * route's parser. This module is the run route's half: the seven numbers.
 */
import { dateOf, forbiddenKeyIn, isRecord, poolOf } from "./request-shape.js";
import type { SimParams } from "../../core/types/sim-params.js";

/** A request that passed every structural check. */
export type ParsedRunRequest = {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
};

/** The result of reading a body: either a request, or a sentence saying why not. */
export type ParseOutcome =
  | { readonly ok: true; readonly request: ParsedRunRequest }
  | { readonly ok: false; readonly reason: string };

/** The numeric parameters, by the name they carry on the wire. */
const NUMERIC: readonly (keyof SimParams)[] = [
  "size",
  "widthPct",
  "lookbackDays",
  "gasUsd",
  "swappedFraction",
  "feeTier",
];

/**
 * Reads a request body as JSON, refusing anything that is not one.
 *
 * ## Why this lives beside the parser rather than in each route
 *
 * Both `POST /api/simulation/run` and `POST /api/simulation/authorize` accept the same body. A
 * second copy of these three branches is a second place for the "empty body" sentence to drift,
 * and the sentence is the only thing a caller with a broken client sees. One reader, one wording.
 *
 * It is separate from `parseRunRequest` because the two answer different questions: this one is
 * about whether the transport carried a JSON document at all, and that one is about whether the
 * document describes a request. A route reports them differently — the first is always a
 * `request` refusal, and the second may not be.
 */
export async function readJsonBody(
  request: Request,
): Promise<{ readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly reason: string }> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, reason: "The request body could not be read." };
  }

  if (text.trim() === "") {
    return { ok: false, reason: "The request body is empty; a simulation needs a pool, a date and params." };
  }

  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "The request body is not valid JSON." };
  }
}

export function parseRunRequest(body: unknown): ParseOutcome {
  if (!isRecord(body)) return no("The request body must be a JSON object.");

  const forbidden = forbiddenKeyIn(body);
  if (forbidden !== null) return no(forbidden);

  const pool = poolOf(body);
  if (!pool.ok) return no(pool.reason);

  const date = dateOf(body);
  if (!date.ok) return no(date.reason);

  const params = parseParams(body.params);
  if (!params.ok) return no(params.reason);

  return { ok: true, request: { pool: pool.pool, date: date.date, params: params.params } };
}

type ParamsOutcome =
  | { readonly ok: true; readonly params: SimParams }
  | { readonly ok: false; readonly reason: string };

/**
 * Every parameter, with its type checked.
 *
 * Bounds are deliberately absent: `simulate` clamps against config and throws a `ClampError`
 * naming the bound, so a value that is a number but out of range is the engine's refusal to make,
 * not this module's. What is checked here is only that each field is the *kind* of value the
 * engine can compute with.
 */
function parseParams(value: unknown): ParamsOutcome {
  if (!isRecord(value)) return { ok: false, reason: "The request must carry a params object." };

  for (const key of NUMERIC) {
    const field = value[key];
    if (typeof field !== "number" || !Number.isFinite(field)) {
      return { ok: false, reason: `params.${key} must be a finite number.` };
    }
  }

  const model = value.model;
  if (model !== "cp" && model !== "clmm") {
    return { ok: false, reason: 'params.model must be "cp" or "clmm".' };
  }

  const includeCosts = value.includeCosts;
  if (typeof includeCosts !== "boolean") {
    return { ok: false, reason: "params.includeCosts must be a boolean." };
  }

  return {
    ok: true,
    params: {
      size: value.size as number,
      widthPct: value.widthPct as number,
      lookbackDays: value.lookbackDays as number,
      model,
      includeCosts,
      gasUsd: value.gasUsd as number,
      swappedFraction: value.swappedFraction as number,
      feeTier: value.feeTier as number,
    },
  };
}

function no(reason: string): ParseOutcome {
  return { ok: false, reason };
}
