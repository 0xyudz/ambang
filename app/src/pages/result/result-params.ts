/**
 * The `#/result?…` link, read back into a request.
 *
 * The parameters travel in the URL (see `RunButton.tsx`) so a result is linkable,
 * reloadable, and checkable by someone else. Reading them back is therefore part
 * of the trust story rather than a convenience: if this parser disagreed with the
 * form about what is legal, a pasted link could ask the engine for something the
 * form would have refused, and the failure would look like a broken product
 * instead of a bad link.
 *
 * So every field is read with the form's own reader, which calls the engine's own
 * clamp. The only thing this module adds is wording: a bad link names the query
 * key it came from, because "Width must be between 1.00% and 99.00%" does not
 * tell anyone which of seven keys to fix.
 *
 * ## The fee arrives as a fraction, and is read as one
 *
 * `RunButton` sends `fee=0.0025` — the unit `SimParams` holds — so a link
 * reproduces the run byte for byte. It is read with `readFeeFraction`, not
 * `readField("feeTier", …)`, because the latter expects **percent** and divides
 * by 100: a fraction would come back a hundred times too small, which is a
 * factor-of-100 error rather than a rounding one.
 *
 * The smaller hazard is behind the same door. Routing a fraction through percent
 * means multiplying by 100 and dividing back, and that round trip is not exact for
 * every legal tier — `String(0.0007 * 100)` is `"0.06999999999999999"`. A fee that
 * moved in the last place hashes differently, and the verifier would then tell a
 * judge that a correct run did not match.
 */
import { buildParams, modelFor, readFeeFraction, readField } from "../configurator/param-fields.js";
import { FIELD_ORDER } from "../configurator/useSimulationParams.js";
import type { FieldName, FieldRead } from "../configurator/param-fields.js";
import type { PoolType } from "../../../../core/types/pool-meta.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/** Everything a link can say without reading the snapshot. */
export type SimulationRequest = {
  readonly pool: string;
  readonly date: string;
  readonly values: Readonly<Record<FieldName, number>>;
  readonly includeCosts: boolean;
};

export type ParsedQuery =
  | { readonly ok: true; readonly request: SimulationRequest }
  | { readonly ok: false; readonly reason: string };

/** The query key each field travels under. Named once, so the writer and reader agree. */
const URL_PARAM: Readonly<Record<FieldName, string>> = {
  size: "size",
  widthPct: "width",
  lookbackDays: "lookback",
  feeTier: "fee",
};

export function parseResultQuery(query: string): ParsedQuery {
  const search = new URLSearchParams(query);

  const located = readLocation(search);
  if (!located.ok) return located;

  const includeCosts = readCostsFlag(search.get("costs"));
  if (includeCosts === null) {
    return {
      ok: false,
      reason:
        `The link's costs flag must be 1 or 0, got "${search.get("costs") ?? ""}". ` +
        "Start again on the Size screen.",
    };
  }

  const values = readValues(search);
  if ("reason" in values) return { ok: false, reason: values.reason };

  return {
    ok: true,
    request: { pool: located.pool, date: located.date, values: values.values, includeCosts },
  };
}

/**
 * The writer, beside the reader.
 *
 * These two have to agree on every key and every unit, and the way they stop
 * agreeing is by living in different files — the configurator writes the link, the
 * result page reads it, and a rename on one side produces a result page that says
 * the parameter is missing. Keeping both here means a key is renamed once.
 *
 * `fee` is written as a fraction, the unit `SimParams` holds, so the round trip is
 * `String(feeTier)` and back with no arithmetic in between. `costs` is written as
 * `1`/`0` rather than a word because the reader refuses anything else, deliberately:
 * a missing flag must never be read as "costs included".
 */
export function resultQuery(request: {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
}): string {
  const { params } = request;
  return new URLSearchParams({
    pool: request.pool,
    date: request.date,
    size: String(params.size),
    width: String(params.widthPct),
    lookback: String(params.lookbackDays),
    fee: String(params.feeTier),
    costs: params.includeCosts ? "1" : "0",
  }).toString();
}

/** The full hash href, so the caller does not have to remember the `#/result?`. */
export function resultHref(request: {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
}): string {
  return `#/result?${resultQuery(request)}`;
}

/**
 * The engine parameters, once the snapshot has named the venue's curve.
 *
 * `buildParams` is the same function the form uses, so a link and a click produce
 * identical `SimParams` — including the fixed manual-deposit fraction and the gas
 * price, which are not in the URL because they are properties of the product, not
 * of the question. That is what lets the receipt's params be the params the form
 * showed.
 */
export function resultParams(
  request: SimulationRequest,
  poolType: PoolType,
): SimParams | null {
  return buildParams({
    values: request.values,
    includeCosts: request.includeCosts,
    model: modelFor(poolType),
  });
}

/** The file a result link names: one pool, one date, no fallback. */
export type SnapshotRef = { readonly pool: string; readonly date: string };

/**
 * The snapshot a link asks for — which is a pair, not "the newest one for this pool".
 *
 * This exists because the configurator's hook answers a different question. It
 * loads the **newest** snapshot, which is right for configuring today's decision
 * and wrong for a result link: the receipt records a `date`, and running a newer
 * file would produce a card that is correct about a question nobody asked, with a
 * hash that does not match the date it claims.
 *
 * Returning `null` for an unparseable link keeps the caller from having to invent
 * a date, and the page never renders a result from it.
 */
export function resultLocation(parsed: ParsedQuery): SnapshotRef | null {
  if (!parsed.ok) return null;
  return { pool: parsed.request.pool, date: parsed.request.date };
}

type Located =
  | { readonly ok: true; readonly pool: string; readonly date: string }
  | { readonly ok: false; readonly reason: string };

/** A result page with no pool or no date is a stale or hand-edited link, not an error. */
function readLocation(search: URLSearchParams): Located {
  const pool = search.get("pool")?.trim() ?? "";
  const date = search.get("date")?.trim() ?? "";
  if (pool === "" || date === "") {
    return {
      ok: false,
      reason:
        "This link does not name a pool and a snapshot date. " +
        "Pick a pool on the Find Pool screen and size the position again.",
    };
  }
  return { ok: true, pool, date };
}

/**
 * `null` for anything that is not the two values the writer emits.
 *
 * A missing flag is not read as "costs included": a link written by hand would
 * then silently change the meaning of the net figure, and `costsIncluded` is the
 * one flag the card must never guess.
 */
function readCostsFlag(raw: string | null): boolean | null {
  if (raw === "1") return true;
  if (raw === "0") return false;
  return null;
}

function readValues(
  search: URLSearchParams,
): { readonly values: Record<FieldName, number> } | { readonly reason: string } {
  const values = {} as Record<FieldName, number>;

  for (const name of FIELD_ORDER) {
    const read = readOne(name, search.get(URL_PARAM[name]));
    if (read.error !== null) return { reason: read.error };
    values[name] = read.value!;
  }

  return { values };
}

function readOne(name: FieldName, raw: string | null): FieldRead {
  const label = `The link's ${URL_PARAM[name]}`;
  if (raw === null || raw.trim() === "") {
    return { value: null, error: `${label} is missing. Start again on the Size screen.` };
  }

  const read = name === "feeTier" ? readFeeFraction(raw) : readField(name, raw);
  if (read.error === null) return read;

  return { value: null, error: `${label} is not usable. ${read.error}` };
}
