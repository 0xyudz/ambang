/**
 * Where a live record's bytes came from, how old they are, and whether the response was whole.
 *
 * ## Why this is one component and not three copies
 *
 * The live card, the live detail page and the live Intelligence body each print this note above
 * their figures, because a reader who scans numbers first assumes they are live. Three copies of
 * the same five lines is how one of them comes to print `origin === "live"` for a cached
 * response, which is the one claim `core/market/origin.ts` exists to keep single-sourced.
 *
 * ## Why `role="note"` and not a heading
 *
 * It qualifies the figures rather than starting a section. A reader navigating by headings
 * should reach the pool's readings, not stop here.
 *
 * ## Why provenance is a slot rather than a flag
 *
 * The card is narrow and prints the three standard lines plus the address; the detail page has
 * room for the request path and retrieval time as well. `sourceLines` builds those sentences in
 * `live-detail-figures.ts`, so the caller passes the lines it has room for and this component
 * decides nothing about which ones are worth printing.
 */
import {
  freshnessDetail,
  freshnessLabel,
  originDetail,
  originHeading,
  recordCompleteness,
} from "./live-figures.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export function LiveSourceNote({
  record,
  provenance = [],
}: {
  readonly record: MarketPoolRecord;
  /** Extra sentences about the requests behind the record, when the surface has room. */
  readonly provenance?: readonly string[];
}) {
  return (
    <div className="live-source" role="note">
      <p className="live-source__head">
        <span className="live-source__origin">{originHeading(record.origin)}</span>
        <span className="live-source__freshness">{freshnessLabel(record.freshness)}</span>
      </p>
      <p className="live-source__detail">{originDetail(record.origin)}</p>
      <p className="live-source__detail">{freshnessDetail(record.freshness)}</p>
      <p className="live-source__detail">{recordCompleteness(record.completeness)}</p>
      {provenance.map((line) => (
        <p key={line} className="live-source__detail">
          {line}
        </p>
      ))}
      <p className="live-source__detail live-source__address">{record.poolAddress}</p>
    </div>
  );
}
