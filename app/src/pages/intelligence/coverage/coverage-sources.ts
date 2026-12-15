/**
 * "Data Sources": the requests the committed file actually records.
 *
 * ## Why this is the snapshot's own provenance and not a provider list
 *
 * The mockup's table lists four *providers* — CoinGecko, Solana RPC, PREDICT, "Other" — each with
 * a coverage percentage, a health pill and a "24m ago" timestamp. None of that exists here. There
 * is one provider for pool and candle data, one RPC for trades, and no health monitor: a pill
 * reading "Healthy" would be this page's opinion, and an age would be a second authority beside
 * the deployment's freshness policy.
 *
 * What the file does carry is `provenance`: one row per API request that contributed, with the
 * endpoint, the exact parameters sent, the response status and the instant it was fetched. That is
 * the same table's shape — four rows, a source, a status and a time — filled with measurements
 * rather than with a health score.
 *
 * ## Why the pool address is not printed
 *
 * Every path in the file names the same pool, and the card's heading already says which pool it
 * is. Repeating a 44-character address in four rows would push the status and the timestamp off a
 * 460px card, so the path is shown with its pool segment elided and the full path kept in the
 * row's `title` — a shortening of the label, never a substitution for it.
 */
import type { Provenance } from "../../../../../core/types/snapshot.js";

/** One recorded request. */
export type SourceRow = {
  readonly key: string;
  /** What the request asked for, in the provider's own vocabulary. */
  readonly label: string;
  /** The parameters sent, values untouched. */
  readonly params: string;
  /** The response status, as the file recorded it. */
  readonly status: string;
  /** The UTC day the request completed. */
  readonly fetchedDate: string;
  /** The instant within that day, to the millisecond, exactly as recorded. */
  readonly fetchedTime: string;
  /** `true` for a 2xx status. Decides the mark, never the wording. */
  readonly ok: boolean;
  /** The endpoint with the pool elided, for the row's `title`. */
  readonly path: string;
};

/** The endpoint suffixes this product reads, and the name each one is given. */
const ENDPOINTS: readonly { readonly suffix: string; readonly label: string }[] = [
  { suffix: "/ohlcv/hour", label: "Hourly OHLCV" },
  { suffix: "/ohlcv/day", label: "Daily OHLCV" },
];

export function sourceRows(provenance: readonly Provenance[]): readonly SourceRow[] {
  return provenance.map((row, index) => ({
    key: `${row.path}#${String(index)}`,
    label: labelOf(row.path),
    params: describeParams(row.params),
    status: `HTTP ${String(row.status)}`,
    fetchedDate: row.fetchedAt.slice(0, 10),
    fetchedTime: row.fetchedAt.slice(11, 23),
    ok: row.status >= 200 && row.status < 300,
    path: elidePool(row.path),
  }));
}

/**
 * The request's name.
 *
 * An endpoint this build does not recognise keeps its own last path segment rather than being
 * folded into "Other": a file that recorded a request nobody expected is a fact worth seeing, and
 * a generic label would hide it.
 */
function labelOf(path: string): string {
  const known = ENDPOINTS.find((entry) => path.endsWith(entry.suffix));
  if (known !== undefined) return known.label;
  if (/\/pools\/[^/]+$/u.test(path)) return "Pool metadata";

  return path.split("/").filter((part) => part !== "").at(-1) ?? path;
}

/** The pool address out of a path, so four rows can fit one column. */
function elidePool(path: string): string {
  return path.replace(/\/pools\/[^/]+/u, "/pools/{pool}");
}

/**
 * The parameters, as sent.
 *
 * `before_timestamp` is an epoch second, which is unreadable beside `limit 1000`; it is printed as
 * the UTC day it names, which is the same number formatted rather than a derived one.
 */
function describeParams(params: Readonly<Record<string, string | number | boolean>>): string {
  const parts = Object.entries(params).map(([key, value]) =>
    key === "before_timestamp" && typeof value === "number"
      ? `before ${new Date(value * 1000).toISOString().slice(0, 10)}`
      : `${key} ${String(value)}`,
  );

  return parts.length === 0 ? "no parameters" : parts.join(" \u00b7 ");
}
