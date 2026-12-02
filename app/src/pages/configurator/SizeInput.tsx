import { formatUsd, formatUsdWhole } from "../../../../core/format/usd.js";
import { shareOfPool } from "../../../../core/engine/fees/share-of-pool.js";
import { formatPct } from "../../../../core/format/pct.js";
import type { Clamp } from "../../../../core/types/config.js";
import type { FieldState } from "./useSimulationParams.js";

/**
 * Position size, and the share of the pool it buys.
 *
 * The share is the number that actually determines the fee, so it belongs here
 * rather than on the result page: a user who does not see it cannot understand
 * why $1,000 into a $5.6M pool earns almost nothing, and will read the fee line as
 * a broken product instead of an accurate one.
 *
 * The share is a **lower bound** on a concentrated pool. `reserveInUsd` includes
 * capital that is idle at the current price, so the real earning share is higher
 * and the API does not say by how much. The note says so, because a fee figure
 * built on an understated share must not look exact.
 *
 * `bounds` is a required prop rather than a config read inside the component. The
 * input's own `min`/`max` must be the same numbers the clamp enforces, and a
 * component that fetched them itself could only be tested against the one
 * config that happens to be loaded — which is how a hand-typed literal passes.
 */
export function SizeInput({
  field,
  onChange,
  tvlUsd,
  bounds,
}: {
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly tvlUsd: number | null;
  readonly bounds: Clamp;
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor="size">
        Position size (USD)
      </label>
      <input
        id="size"
        className="field__input num"
        type="number"
        min={bounds.min}
        max={bounds.max}
        step={100}
        inputMode="decimal"
        value={field.raw}
        aria-invalid={field.error !== null}
        aria-describedby="size-note"
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="field__note" id="size-note">
        {field.error ?? shareNote(field.raw, tvlUsd)}
      </p>
    </div>
  );
}

/**
 * `$1,000 · 0.02% of the $5,586,527 TVL`, or the reason the share cannot be stated.
 *
 * A pool with no TVL makes `shareOfPool` return `1`, which is arithmetically
 * right and reads as a great outcome. It is surfaced as a warning instead: a pool
 * with no TVL has no volume either, so the fee this feeds is zero regardless.
 */
function shareNote(raw: string, tvlUsd: number | null): string {
  if (tvlUsd === null) {
    return "Pool TVL is not available from the API, so the share cannot be stated.";
  }

  const size = Number(raw.trim());
  if (raw.trim() === "" || !Number.isFinite(size) || size <= 0) {
    return "Enter an amount to see what share of the pool it buys.";
  }
  if (tvlUsd === 0) {
    return "This pool reports no TVL, so the position would be the whole pool. No volume means no fee.";
  }

  const share = shareOfPool(size, tvlUsd);
  return (
    `${formatUsd(size)} · ${formatPct(share, 4)} of the ${formatUsdWhole(tvlUsd)} TVL — ` +
    "a lower bound on a concentrated pool, which holds idle capital at the current price."
  );
}
