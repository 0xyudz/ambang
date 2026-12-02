import type { Clamp } from "../../../../core/types/config.js";
import type { FeeTierSource } from "../../../../core/types/pool-meta.js";

/**
 * The fee tier, pre-filled from the chain and editable.
 *
 * The pre-fill is a chain result, not a measurement: Phase 0 found
 * `pool_fee_percentage` null for every Solana pool sampled, so what usually
 * arrives here is a documented DEX default. The note under the field names the
 * source, and stops naming it the moment the user types — a fee the user entered
 * must never read as one Coingecko measured.
 *
 * `bounds` is required and arrives already in percent, because the clamp holds a
 * fraction (`0.1` means 10%) and this field renders percent. The conversion
 * belongs to the caller: a component that converted it itself could only be
 * tested against one config, which is how a literal slips back in.
 */
const SOURCE_LABEL: Readonly<Record<FeeTierSource, string>> = {
  api: "from the API",
  "dex-default": "from the DEX default",
  user: "from your input",
};

export function FeeTierField({
  raw,
  error,
  source,
  onChange,
  bounds,
}: {
  readonly raw: string;
  readonly error: string | null;
  readonly source: FeeTierSource | null;
  readonly onChange: (raw: string) => void;
  readonly bounds: Clamp;
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor="fee">
        Fee tier (%)
      </label>
      <input
        id="fee"
        className="field__input num"
        type="number"
        min={bounds.min}
        max={bounds.max}
        step={0.01}
        inputMode="decimal"
        value={raw}
        aria-invalid={error !== null}
        aria-describedby="fee-note"
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="field__note" id="fee-note">
        {error ?? describe(source)}
      </p>
    </div>
  );
}

function describe(source: FeeTierSource | null): string {
  if (source === null) {
    return (
      "No fee tier from the API and no DEX default for this venue. " +
      "Enter the tier this position would pay."
    );
  }
  return `Pre-filled ${SOURCE_LABEL[source]}. Edit it if your position sits in a different tier.`;
}
