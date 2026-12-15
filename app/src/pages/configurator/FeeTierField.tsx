import type { Clamp } from "../../../../core/types/config.js";
import { FEE_SOURCE_SHORT } from "../../../../core/format/fee-source.js";
import type { FeeTierSource } from "../../../../core/types/pool-meta.js";

/**
 * The fee tier, pre-filled from the chain and editable.
 *
 * The pre-fill is a chain result, not a measurement: Phase 0 found
 * `pool_fee_percentage` null for every Solana pool sampled, so what usually
 * arrives here is a tier taken from `config.feeTier.dexDefaults`. The note under
 * the field names the source, and stops naming it the moment the user types — a
 * fee the user entered must never read as one Coingecko measured.
 *
 * The note does **not** call the pre-fill a DEX default. No venue here has one:
 * Raydium CLMM publishes four tiers, Orca nine, PancakeSwap v3 seventeen, and
 * Orca states outright that each tier for a pair is a separate pool. So the
 * pre-fill is one commonly-used tier, and the note says "a typical tier for this
 * venue, not your pool's tier" rather than implying the pool charges it. See
 * `core/format/fee-source.ts`.
 *
 * `bounds` is required and arrives already in percent, because the clamp holds a
 * fraction (`0.1` means 10%) and this field renders percent. The conversion
 * belongs to the caller: a component that converted it itself could only be
 * tested against one config, which is how a literal slips back in.
 */
const SOURCE_LABEL = FEE_SOURCE_SHORT;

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
        Fee tier (%) <span className="field__flag">Required</span>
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
      <p className={noteClass(raw, error, source)} id="fee-note">
        {note(raw, error, source)}
      </p>
    </div>
  );
}

/**
 * Whether the note is a rejection this time.
 *
 * The same condition `note` uses to decide *what* to print, so the colour and the
 * sentence cannot disagree: an untouched empty field is explained rather than rejected,
 * and a field the reader emptied after typing is a real error.
 */
function noteClass(raw: string, error: string | null, source: FeeTierSource | null): string {
  const rejected = error !== null && !(raw.trim() === "" && source === null);
  return rejected ? "field__note field__note--error" : "field__note";
}

/**
 * The line under the field.
 *
 * An untouched empty field is not a mistake the user made, so it does not get the
 * "required" rejection: it gets the reason it is empty and what to put there. A
 * field the user emptied *after* typing is a different case and keeps the
 * rejection. Measured: PancakeSwap's tier is pair-specific and unrecorded, and the
 * note read `Fee tier is required.` — which blames the user for a gap in the data.
 */
function note(raw: string, error: string | null, source: FeeTierSource | null): string {
  const untouchedEmpty = raw.trim() === "" && source === null;
  if (error !== null && !untouchedEmpty) return error;
  return describe(source);
}

function describe(source: FeeTierSource | null): string {
  if (source === null) {
    return (
      "No fee tier from the API and no typical tier recorded for this venue. " +
      "Enter the tier this pool charges — it is the largest input to the fee figure."
    );
  }
  if (source === "dex-default") {
    return (
      "Pre-filled with a typical tier for this venue. " +
      "Check your pool: it may charge a different one."
    );
  }
  return `Pre-filled ${SOURCE_LABEL[source]}. Edit it if your position sits in a different tier.`;
}
