/**
 * The two fields that describe what is charged, rather than what is positioned.
 *
 * ## Why these sit together and apart from the three position fields
 *
 * A reader choosing a size, a width and a window is describing the position. The fee tier
 * and the cost toggle describe what will be *charged* against it, and the fee is the one
 * value on this form that usually did not come from the pool's own record — it opens from
 * the venue-typical table because the API returned `null`. Grouping them states that
 * difference in the layout as well as in the provenance table below.
 */
import { CostToggle } from "./CostToggle.js";
import { FeeTierField } from "./FeeTierField.js";
import { fieldDisplayBounds } from "./param-fields.js";
import type { SimulationParamsState } from "./useSimulationParams.js";

export function CostFields({ form }: { readonly form: SimulationParamsState }) {
  return (
    <>
      <FeeTierField
        raw={form.fields.feeTier.raw}
        error={form.fields.feeTier.error}
        source={form.feeTierDraft?.source ?? null}
        onChange={(raw) => form.setField("feeTier", raw)}
        bounds={fieldDisplayBounds("feeTier")}
      />
      <CostToggle checked={form.includeCosts} onChange={form.setIncludeCosts} />
    </>
  );
}
