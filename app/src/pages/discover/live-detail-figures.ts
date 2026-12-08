/**
 * The fields a live pool detail page adds beyond the card, in the product's words.
 *
 * ## Why the creation time is a date and not a fresh figure
 *
 * The API sends `pool_created_at` as an ISO instant. `Date.parse` is the only
 * check available in the browser; a value it cannot read becomes a missing field
 * with a reason rather than `Invalid Date` printed as if it were a time.
 *
 * ## Why provenance is a list of sentences
 *
 * A record may be the product of several requests, and the detail page has room to
 * name them. When the list is empty that is itself a fact about the payload, so it
 * is reported as a missing source rather than silently dropping the panel.
 */
import { dexLabel } from "./card-links.js";
import { missing } from "../../../../core/format/usd.js";
import type { Figure } from "./figures.js";
import type {
  MarketProvenance,
  Observed,
} from "../../../../core/types/market-data.js";

/** The pair the API named, or why it did not. */
export function pairFigure(name: Observed<string>): Figure {
  return name.present ? name.value : missing(name.reason);
}

/** The venue, mapped to its product name. An unmapped id is shown, never hidden. */
export function venueFigure(dex: Observed<string>): Figure {
  return dex.present ? dexLabel(dex.value) : missing(dex.reason);
}

/** The creation instant as a calendar date, or why it is not one. */
export function createdFigure(value: Observed<string>): Figure {
  if (!value.present) return missing(value.reason);

  const parsed = Date.parse(value.value);
  if (!Number.isFinite(parsed)) {
    return missing("The API sent a pool creation time that is not a date.");
  }

  return new Date(parsed).toISOString().slice(0, 10);
}

/**
 * Where the record came from and when it was read.
 *
 * The `sourceTimestamp`, when the upstream supplies one, is a different fact from
 * `retrievedAt`: the first is the observation, the second is our read. Both are
 * printed rather than folded into one, so a stale market observation cannot pass
 * for a stale retrieval or the reverse.
 */
export function sourceLines(provenance: readonly MarketProvenance[]): readonly string[] {
  const first = provenance[0];
  if (first === undefined) {
    return ["The API response recorded no data source or retrieval time."];
  }

  const observed = first.sourceTimestamp === null ? [] : [`Observed ${first.sourceTimestamp}`];

  return [
    `Source ${first.sourceId} · ${first.path}`,
    `Retrieved ${first.retrievedAt}`,
    ...observed,
  ];
}
