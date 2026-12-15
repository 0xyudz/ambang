/**
 * The range control, as the design's own chip cluster.
 *
 * ## Why this is a chip group and not a `<select>`
 *
 * The design puts its range in the head's control slot: four small pills, one of them on. A
 * native dropdown in the same slot read as a form field on a dashboard — and it was the only
 * control on the page, so it carried more visual weight than the figures it filtered. Three
 * mutually exclusive options are a radio group, and a radio group is what the mockup draws.
 *
 * ## Why the chips say `12H` / `24H` / `All`
 *
 * `SUPPORTED_RANGES` names are sentences ("Last 24 hours"), which is right in a `<select>` and
 * wrong in a 40px pill. The short label is derived from the range's own `hours` rather than
 * stored beside it, so the pill and the range cannot disagree about which slice it is: `null`
 * hours is the "all available" range and is the only one that is not a count of hours.
 *
 * ## Why the selection is compared by name and not by index
 *
 * The button's identity is the range's name, so the control's state is the value the reader
 * sees. Comparing by index would break the moment a range is inserted in the middle, and the
 * control would silently show one range while the data was cut with another.
 */
import { SUPPORTED_RANGES } from "./useHistoricalMarketData.js";
import type { TimeRange } from "./useHistoricalMarketData.js";

/** The pill's label: a count of hours, or the word for "everything returned". */
export function rangeLabel(range: TimeRange): string {
  if (range.hours === null) return "All";
  return `${String(range.hours)}H`;
}

export function RangeSelector({
  selected,
  onSelect,
}: {
  readonly selected: TimeRange;
  readonly onSelect: (range: TimeRange) => void;
}) {
  return (
    <div className="hist-range" role="radiogroup" aria-label="Time range">
      {SUPPORTED_RANGES.map((range) => (
        <button
          key={range.name}
          type="button"
          role="radio"
          aria-checked={range.name === selected.name}
          title={range.name}
          className={
            range.name === selected.name ? "hist-range__chip hist-range__chip--on" : "hist-range__chip"
          }
          onClick={() => onSelect(range)}
        >
          {rangeLabel(range)}
        </button>
      ))}
    </div>
  );
}
