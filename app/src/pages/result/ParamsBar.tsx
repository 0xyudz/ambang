/**
 * The run's inputs, as the bar the mockup puts above the results.
 *
 * ## Why the inputs are printed again
 *
 * The link carried them, the receipt repeats them, and this bar prints them a third time — on
 * purpose. A result screen is read out of context: pasted into a chat, screenshotted, or opened
 * a week after the link was written. Every number on the page below is conditional on four
 * choices, and a reader who cannot see those choices cannot tell whether `+$346.51` describes
 * the position they are holding or one they abandoned.
 *
 * ## Why each cell states its own basis
 *
 * The mockup's bar shows `1,000 USDC`, `$165.00 – $195.00` and `0.30%` with no qualification,
 * because a mockup has no provenance. Here the price range is centred on the **entry** close
 * rather than on spot, and the fee tier is either the snapshot's recorded tier or the venue's
 * typical one. Both facts change how the range should be read, so each travels with its cell
 * rather than being explained once in a paragraph elsewhere.
 *
 * ## Why the status is the model, not "Simulation Complete"
 *
 * The mockup's green chip says the simulation finished. That is true here too and says nothing:
 * a run either produced a card or produced a refusal, so a chip confirming the card exists is
 * decoration. What a reader actually needs to know before trusting the figures is whether the
 * engine modelled a concentrated range or a constant-product pool, and whether costs were
 * charged — because those two choices move the net more than anything else on the page.
 */
import { formatPct } from "../../../../core/format/pct.js";
import { formatUsd, formatUsdWhole } from "../../../../core/format/usd.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";

export function ParamsBar({
  params,
  output,
}: {
  readonly params: SimParams;
  readonly output: SimulateOutput;
}) {
  return (
    <section className="result__params" aria-label="The inputs this run used">
      <Cell label="Position size" value={formatUsdWhole(params.size)} note="USD, at entry" />
      <Cell
        label="Price range"
        value={`${formatUsd(output.bounds.lower)} – ${formatUsd(output.bounds.upper)}`}
        note={`±${formatPct(params.widthPct / 100, 0)} around the entry close`}
      />
      <Cell
        label="Fee tier"
        value={formatPct(params.feeTier)}
        note={params.includeCosts ? "charged on every swap" : "modelled, not charged"}
      />
      <Cell
        label="Window"
        value={String(params.lookbackDays)}
        note={output.summary.interval === "hour" ? "hourly candles" : "daily candles"}
      />
      <p className="result__model">
        <span className="result__model-chip">
          {output.model.model === "clmm" ? "Concentrated range" : "Constant product"}
        </span>
        <span className="result__model-note">{modelNote(params, output)}</span>
      </p>
    </section>
  );
}

/** One input, with the fact that qualifies it. */
function Cell({
  label,
  value,
  note,
}: {
  readonly label: string;
  readonly value: string;
  readonly note: string;
}) {
  return (
    <div className="result__param">
      <p className="result__param-label">{label}</p>
      <p className="result__param-value num">{value}</p>
      <p className="result__param-note">{note}</p>
    </div>
  );
}

/**
 * What the chip's model word means for the figures below.
 *
 * The `isConservative` flag is the engine's own statement that a constant-product curve was
 * applied to a pool that may be concentrated, so the IL it reports may be *lower* than the
 * truth. That is the one qualification a reader must not have to go looking for, and it
 * overrides the cost sentence because it moves the headline rather than one term of it.
 */
function modelNote(params: SimParams, output: SimulateOutput): string {
  if (output.model.isConservative) {
    return "Constant product applied to a pool that may be concentrated: the loss shown may be understated.";
  }
  if (params.includeCosts) return "Entry, exit and rebalance costs are charged.";
  return "Costs are reported but excluded from the net.";
}
