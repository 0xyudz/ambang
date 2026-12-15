/**
 * What a Strategy Autopsy link names, in the three shapes it can take.
 *
 * ## Why the link is read here and not in the page
 *
 * The page has to decide three things from the query — which pool it is about, whether a
 * Planner result was handed over, and whether the link was unusable — and each of those
 * feeds a different sentence on screen. Doing that with three separate `URLSearchParams`
 * reads in the page would let the answers disagree: a link whose `pool` was read one way for
 * the picker and another for the notice is how a page ends up analysing one pool under
 * another's heading.
 *
 * ## Why a bare `pool=` is a legitimate link and not a malformed result link
 *
 * A result link carries seven values because it has to reproduce a run. A pool link carries
 * one because it names a subject. The live-pool page offers the second — a reader looking at
 * a pool wants its autopsy, not a run — and reading it as a broken result link would show
 * them an error for following a correct door.
 *
 * The two are told apart by which keys are present, not by which ones parse: a link carrying
 * `date` or `size` is *trying* to be a result link, and one that fails that reading is
 * `malformed` rather than quietly demoted to a pool link. Demoting it would analyse the right
 * pool while silently discarding the assumptions the link named, and the reader would have
 * no way to see that had happened.
 */
import { parseResultQuery } from "../result/result-params.js";

/**
 * A Planner result handed to this module through the URL.
 *
 * These are the same seven values `#/result` reads, so a link that works for the Planner
 * works here. The module does not re-derive them; it reads what the link named.
 */
export type AutopsyRequest = {
  readonly pool: string;
  readonly date: string;
  readonly sizeUsd: number;
  readonly widthPct: number;
  readonly lookbackDays: number;
  readonly feeTier: number;
  readonly includeCosts: boolean;
};

/** What a link asked this module to analyse. */
export type AutopsyTarget =
  | { readonly kind: "result"; readonly request: AutopsyRequest }
  | { readonly kind: "pool"; readonly pool: string }
  | { readonly kind: "malformed"; readonly reason: string };

/**
 * The query keys only a result link carries.
 *
 * `pool` is deliberately absent: both forms name one. A link with any of these is attempting
 * to hand over a run, and it is held to that standard rather than being reinterpreted.
 */
const RESULT_KEYS = ["date", "size", "width", "lookback", "fee", "costs"] as const;

/**
 * Read an autopsy link, or `null` when it names nothing at all.
 *
 * A blank query is the legitimate "opened bare" entry, not an error: the module then offers
 * a picker and says it has no result.
 */
export function parseAutopsyTarget(query: string): AutopsyTarget | null {
  if (query.trim() === "") return null;

  const search = new URLSearchParams(query);
  const pool = search.get("pool")?.trim() ?? "";

  if (claimsResult(search)) return readResult(query);
  if (pool === "") return { kind: "malformed", reason: NO_POOL };

  return { kind: "pool", pool };
}

/** Whether the link carries a key only a result link carries. */
function claimsResult(search: URLSearchParams): boolean {
  return RESULT_KEYS.some((key) => search.has(key));
}

/**
 * A result link, read by the Planner's own reader.
 *
 * `parseResultQuery` is the function `#/result` uses, so a link this module accepts is a link
 * the Planner accepts and the two cannot drift. Its refusal is carried through as the
 * malformed reason, because it names the offending key and that is what the reader has to fix.
 */
function readResult(query: string): AutopsyTarget {
  const parsed = parseResultQuery(query);
  if (!parsed.ok) return { kind: "malformed", reason: parsed.reason };

  const { request } = parsed;

  return {
    kind: "result",
    request: {
      pool: request.pool,
      date: request.date,
      sizeUsd: request.values.size,
      widthPct: request.values.widthPct,
      lookbackDays: request.values.lookbackDays,
      feeTier: request.values.feeTier,
      includeCosts: request.includeCosts,
    },
  };
}

/** Said when a link carries neither a pool nor a result. */
const NO_POOL =
  "This link names neither a pool nor a Planner result, so there is nothing to analyse. " +
  "Pick a pool below, or open Strategy Autopsy from a Planner result.";

/**
 * The pool a link names, when it names one.
 *
 * A malformed link names none: it may still contain a `pool` key, but the rest of it was
 * refused, so treating that pool as selected would analyse it while silently discarding the
 * assumptions the link tried to hand over.
 */
export function poolOf(target: AutopsyTarget | null): string | null {
  if (target === null || target.kind === "malformed") return null;
  return target.kind === "result" ? target.request.pool : target.pool;
}

/**
 * The pool a *result* link named.
 *
 * Only a result link can lend assumptions, so this is the only value `linkNotice` may be
 * given. A bare pool link naming the pool on screen is not a link whose assumptions were
 * dropped — it never carried any — and telling its reader otherwise would invent a problem.
 */
export function linkPoolOf(target: AutopsyTarget | null): string | null {
  return target?.kind === "result" ? target.request.pool : null;
}
