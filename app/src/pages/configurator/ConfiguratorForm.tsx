import { prefillFeeTier } from "../../state/fee-prefill.js";
import { BoundsPreview } from "./BoundsPreview.js";
import { CostToggle } from "./CostToggle.js";
import { FeeTierField } from "./FeeTierField.js";
import { LookbackInput } from "./LookbackInput.js";
import { RunButton } from "./RunButton.js";
import { SizeInput } from "./SizeInput.js";
import { WidthInput } from "./WidthInput.js";
import { lookbackOptions, previewBounds } from "./bounds-preview.js";
import { fieldBounds, fieldDisplayBounds } from "./param-fields.js";
import { useSimulationParams } from "./useSimulationParams.js";
import { widthContext } from "./width-context.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The configurator: four inputs, a live absolute-bounds preview, and one action.
 *
 * Nothing is simulated here. The page configures a question; the result page
 * answers it. That separation is what lets the bounds update on every keystroke
 * without running the engine sixty times a second.
 */

const DEFAULT_SIZE_USD = 1000;
const DEFAULT_LOOKBACK_DAYS = 90;

export function ConfiguratorForm({
  snapshot,
  pool,
}: {
  readonly snapshot: Snapshot;
  readonly pool: string;
}) {
  const candles = snapshot.series.day;
  const form = useSimulationParams({
    poolType: snapshot.pool.type,
    feeTier: prefillFeeTier(snapshot),
    defaultLookbackDays: Math.min(DEFAULT_LOOKBACK_DAYS, candles.length),
    defaultSizeUsd: DEFAULT_SIZE_USD,
  });

  return (
    <section className="configurator">
      <Header snapshot={snapshot} />
      <div className="configurator__grid">
        <InputColumn form={form} candles={candles} tvlUsd={readTvl(snapshot)} />
        <PreviewColumn form={form} candles={candles} pool={pool} snapshot={snapshot} />
      </div>
    </section>
  );
}

function Header({ snapshot }: { readonly snapshot: Snapshot }) {
  return (
    <header className="configurator__header">
      <h1>Size the position</h1>
      <p>
        {snapshot.pool.name} · {snapshot.pool.dex ?? "unknown DEX"} · snapshot{" "}
        {snapshot.fetchedAt.slice(0, 10)}
      </p>
    </header>
  );
}

type ColumnProps = {
  readonly form: SimulationParamsState;
  readonly candles: Snapshot["series"]["day"];
};

function InputColumn({ form, candles, tvlUsd }: ColumnProps & { readonly tvlUsd: number | null }) {
  return (
    <div className="configurator__inputs">
      <SizeInput
        field={form.fields.size}
        onChange={(raw) => form.setField("size", raw)}
        tvlUsd={tvlUsd}
        bounds={fieldBounds("size")}
      />
      <WidthInput
        field={form.fields.widthPct}
        onChange={(raw) => form.setField("widthPct", raw)}
        context={widthContext(candles, Number(form.fields.widthPct.raw), lookbackOf(form))}
        bounds={fieldBounds("widthPct")}
      />
      <LookbackInput
        field={form.fields.lookbackDays}
        onChange={(raw) => form.setField("lookbackDays", raw)}
        options={lookbackOptions(candles.length)}
        availableDays={candles.length}
        bounds={fieldBounds("lookbackDays")}
      />
      <FeeTierField
        raw={form.fields.feeTier.raw}
        error={form.fields.feeTier.error}
        source={form.feeTierDraft?.source ?? null}
        onChange={(raw) => form.setField("feeTier", raw)}
        bounds={fieldDisplayBounds("feeTier")}
      />
      <CostToggle checked={form.includeCosts} onChange={form.setIncludeCosts} />
    </div>
  );
}

function PreviewColumn({
  form,
  candles,
  pool,
  snapshot,
}: ColumnProps & { readonly pool: string; readonly snapshot: Snapshot }) {
  const widthPct = Number(form.fields.widthPct.raw);

  return (
    <div className="configurator__preview">
      <h2>Absolute bounds</h2>
      <BoundsPreview preview={previewBounds(candles, widthPct, lookbackOf(form))} />
      <RunButton
        params={form.params}
        blocker={form.blocker}
        pool={pool}
        date={snapshot.fetchedAt.slice(0, 10)}
      />
    </div>
  );
}

/** The typed lookback, or a window the snapshot certainly cannot fill. */
function lookbackOf(form: SimulationParamsState): number {
  const parsed = Number(form.fields.lookbackDays.raw.trim());
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

/** `null` when the API's string is not a usable number, so the note says why. */
function readTvl(snapshot: Snapshot): number | null {
  const parsed = Number(snapshot.pool.reserveInUsd);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
