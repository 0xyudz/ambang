/**
 * The fee figure, and the band it must never be separated from.
 *
 * ## Why the band is not a detail
 *
 * TVL history does not exist in the Coingecko API: `reserve_in_usd` is a single
 * current value. Projecting fees over 90 days therefore assumes today's TVL held
 * for 90 days, and that assumption is wrong often enough that one number would be
 * misleading. The band is the product's answer to that, so it is rendered as a
 * range on the same line as the figure — never behind a toggle, never in a
 * tooltip, never in a footnote.
 *
 * ## Why `low === high` says `TVL not available`
 *
 * A band of one value is not a narrow band; it is a band that could not be
 * computed. That happens when the snapshot records no usable reserve, and the
 * honest report is the reason rather than `$412 – $412`, which reads as
 * extraordinary precision about a pool whose depth nobody measured.
 */
import { formatUsdWhole } from "../../../../core/format/usd.js";
import type { FeeBand } from "../../../../core/engine/fees/sensitivity-band.js";

/**
 * Whether the three values really are three assumptions.
 *
 * Equality at the edges is the signal, because `computeFeeBandSeries` sorts the
 * three computed values: when TVL is unusable all three come out the same, and
 * when it is usable they differ unless the position is the entire pool.
 */
export function hasUsableBand(band: FeeBand): boolean {
  return band.low !== band.high;
}

export function BandDisplay({ band }: { readonly band: FeeBand }) {
  if (!hasUsableBand(band)) {
    return (
      <span className="band band--unavailable">
        <span className="band__value num">{formatUsdWhole(band.mid)}</span>
        <span className="band__note">
          TVL not available — this snapshot records no usable reserve, so the fee
          cannot be shown as a range.
        </span>
      </span>
    );
  }

  return (
    <span className="band">
      <span className="band__value num">{formatUsdWhole(band.mid)}</span>
      <span className="band__note num">
        band {formatUsdWhole(band.low)} – {formatUsdWhole(band.high)}
      </span>
    </span>
  );
}
