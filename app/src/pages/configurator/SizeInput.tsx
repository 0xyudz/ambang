import { formatUsd, formatUsdFine, formatUsdWhole } from "../../../../core/format/usd.js";
import { shareOfPool } from "../../../../core/engine/fees/share-of-pool.js";
import { formatPct } from "../../../../core/format/pct.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { Clamp } from "../../../../core/types/config.js";
import type { FieldState } from "./useSimulationParams.js";
import type { SeriesWords } from "./sizing-subject.js";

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
  words,
}: {
  readonly field: FieldState;
  readonly onChange: (raw: string) => void;
  readonly tvlUsd: number | null;
  readonly bounds: Clamp;
  /**
   * The vocabulary of the series, which decides one clause of the note.
   *
   * The committed note calls the share "a lower bound on a concentrated pool", because the
   * mechanism is classified from the snapshot and a concentrated pool's reserve includes capital
   * idle at the current price. A live record carries no mechanism classification, so the same
   * clause would state a mechanism the API never published.
   */
  readonly words?: SeriesWords;
}) {
  const invalid = field.error !== null;

  return (
    <div className="ui-amount">
      <label className="ui-amount__label" htmlFor="size">
        Position size (USD) <span className="field__flag">Required</span>
      </label>
      <input
        id="size"
        className="ui-amount__input num"
        type="number"
        min={bounds.min}
        max={bounds.max}
        step={100}
        inputMode="decimal"
        value={field.raw}
        aria-invalid={invalid}
        aria-describedby="size-note"
        onChange={(event) => onChange(event.target.value)}
      />
      <p className={invalid ? "field__note field__note--error" : "field__note"} id="size-note">
        {field.error ?? shareNote(field.raw, tvlUsd, words ?? COMMITTED_WORDS)}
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
 *
 * ## Why a sub-dollar reserve is formatted differently
 *
 * `formatUsdWhole` rounds to whole dollars, so the live Starknet / SOL pool's `$0.00056` reserve
 * printed as `$0` — a positive figure rendered as zero, which is the one substitution this product
 * forbids. Above a dollar the whole-dollar form is kept byte-identical to what the committed path
 * has always printed; below it, `formatUsdFine` chooses decimals from the magnitude.
 *
 * ## Why the closing clause depends on the source
 *
 * On a committed file the mechanism is classified, and a concentrated pool holds idle capital at
 * the current price, so the share computed against the whole reserve is a lower bound. A live
 * record carries no mechanism classification at all, and saying "a concentrated pool" there would
 * be stating a mechanism the API never published.
 */
function shareNote(raw: string, tvlUsd: number | null, words: SeriesWords): string {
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
  const reserve = tvlUsd < 1 ? formatUsdFine(tvlUsd) : formatUsdWhole(tvlUsd);
  return (
    `${formatUsd(size)} · ${formatPct(share, 4)} of the ${reserve} TVL — ` +
    `${shareClause(words)}`
  );
}

/**
 * What the share figure is measured against, in the words the source can support.
 *
 * The committed sentence is unchanged, byte for byte. The live one says what the arithmetic
 * actually divides: the position against the reserve the API reported, with no adjustment for a
 * mechanism the response never classified.
 */
function shareClause(words: SeriesWords): string {
  if (words.source === "live") {
    return (
      "the position against the reserve the API reported. A live reading carries no mechanism " +
      "classification, so this is not adjusted for capital held idle at the current price."
    );
  }

  return "a lower bound on a concentrated pool, which holds idle capital at the current price.";
}
