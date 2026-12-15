/**
 * The live estimate's result: numbers, their bounds, and the sentence that keeps them honest.
 *
 * ## Why this is not the result page
 *
 * `#/result` is addressed by a snapshot date and recomputes from committed evidence, which is
 * what makes its receipt checkable. A live estimate has no date, no hash and no registry entry,
 * so it cannot be addressed by a link and cannot outlive the tab. It is rendered beside the
 * form that produced it, and its first line says what it is not.
 *
 * ## Why the figures still carry assumption lines
 *
 * The estimates are the same engine over the same kind of candles, and the product's rule does
 * not relax because the source is live: a fee, an IL figure and a net must each name what they
 * assume. `assumptionLinesOf` builds the same `AssumptionInput` the receipted card uses, from
 * the live record's reserve and the fee provenance the form already tracks.
 *
 * ## Why a missing reserve blocks the figures
 *
 * The engine needs a reserve to charge slippage. When the live record carries none, the
 * estimate cannot be computed at all, so the outcome is a refusal rather than a card with
 * three figures and one gap. A card whose numbers appeared anyway would be the black box this
 * product exists to replace.
 */
import { KpiRow } from "../../components/Kpi.js";
import { ParamsBar } from "../result/ParamsBar.js";
import { RangeVerdict } from "../result/RangeVerdict.js";
import { moneyKpis } from "../result/money-kpis.js";
import { resultFigures } from "../result/result-figures.js";
import { assumptionLinesOf } from "../../../../core/format/assumption-lines.js";
import { APP_CONFIG } from "../../state/app-config.js";
import type { LiveEstimateOutcome } from "../../../../application/live-estimate.js";
import type { FeeTierDraft } from "./useSimulationParams.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

export function LiveEstimate({
  record,
  params,
  outcome,
  feeTier,
}: {
  readonly record: MarketPoolRecord;
  readonly params: SimParams;
  readonly outcome: LiveEstimateOutcome;
  readonly feeTier: FeeTierDraft | null;
}) {
  if (!outcome.ok) {
    return (
      <section className="live-estimate" aria-labelledby="live-estimate-heading">
        <EstimateHead computed={false} />
        <p className="live-estimate__refusal" role="alert">
          {outcome.reason}
        </p>
      </section>
    );
  }

  const lines = assumptionLinesOf({
    output: outcome.output,
    params,
    feeTier: feeTier ?? { value: params.feeTier, source: "user" },
    reserveInUsd: record.liquidityUsd.present ? record.liquidityUsd.value : "",
    config: APP_CONFIG,
  });

  return (
    <section className="live-estimate" aria-labelledby="live-estimate-heading">
      <EstimateHead computed retrievedAt={outcome.retrievedAt} />
      <ParamsBar params={params} output={outcome.output} />
      <RangeVerdict output={outcome.output} params={params} />
      {lines.ok ? <KpiRow items={moneyKpis(resultFigures({ output: outcome.output, assumptions: lines.input }))} /> : <p className="live-estimate__refusal">{lines.reason}</p>}
    </section>
  );
}

/**
 * The heading and the disclosure, identical for a card and for a refusal.
 *
 * The word "estimate" is in the title rather than in a footnote because a reader who
 * screenshots the card takes the title with it, and "what this position did" would then be read
 * as a record of something that happened.
 */
function EstimateHead({
  computed,
  retrievedAt,
}: {
  readonly computed: boolean;
  readonly retrievedAt?: string | null;
}) {
  return (
    <div className="live-estimate__head">
      <p className="live-estimate__tag">Live estimate — no receipt</p>
      <h2 className="live-estimate__title" id="live-estimate-heading">
        What this position would have done
      </h2>
      <p className="live-estimate__note">
        {computed ? (
          <>
            Computed from the CoinGecko series this screen read
            {retrievedAt === null || retrievedAt === undefined ? (
              ""
            ) : (
              <>
                {" "}
                at <span className="mono">{retrievedAt}</span>
              </>
            )}
            . It is not authorized, carries no snapshot and issues no receipt, so a judge cannot
            recompute it once the live response changes. A committed pool on Discover produces a
            receipted run instead.
          </>
        ) : (
          <>
            The live estimate refused before producing numbers. Nothing was authorized, stored,
            or receipted, and the form above is unchanged.
          </>
        )}
      </p>
    </div>
  );
}
