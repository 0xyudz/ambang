/**
 * Fee Quality — what the model charged for one day, against what the trades say it earned.
 *
 * ## Why the score the mockup leads with is not here
 *
 * The mockup's first panel is a fee quality score: one number out of a hundred saying whether the
 * fee this position earns is good. Nothing in this build computes one. A score needs a method —
 * a defined denominator, a set of cases it has been checked against, and a statement of what a
 * high score would mean — and inventing that method on a screen would be the product asserting a
 * verdict it cannot defend. So the panel is drawn at the design's size with the design's heading
 * and a visible reason, and the audit's four real figures sit above it.
 *
 * ## Why the screen needs a position but not a simulation
 *
 * The audit compares two fees for **one band**: the model's and the tape's. The band comes from
 * `previewBounds`, which is the configurator's own preview and calls the same `computeBounds` on
 * the same window the engine would — so the band is the engine's band without a run having
 * happened. A reader who arrived from a result carries their exact position in the link; a
 * reader who arrived from the landing page gets the product's default position, and the page
 * says which one it audited.
 *
 * ## Why no run is issued here
 *
 * Issuing one would need the authorization gate and a receipt, and this screen asks nothing that
 * requires either: both fees are functions of the snapshot, the band, and one recorded tape. A
 * page that ran a simulation to draw four numbers would be spending the reader's metered quota
 * on a question the page does not answer.
 */
import { KpiRow } from "../../../components/Kpi.js";
import { Unavailable } from "../../../components/Unavailable.js";
import { lookupForScreen } from "../../position/catalogue-lookup.js";
import { requestRef } from "../../position/position-link.js";
import { positionParams } from "../../position/position-params.js";
import { useSnapshotLookup } from "../../position/useSnapshotLookup.js";
import { feeAuditPanel } from "../../result/fee-audit-lines.js";
import { useFeeAudit } from "../../result/useFeeAudit.js";
import { parseIntelligenceQuery } from "../intelligence-query.js";
import { SubScreenHead } from "../SubScreenHead.js";
import {
  SubScreenBadLink,
  SubScreenFailure,
  SubScreenLoading,
  SubScreenNoPool,
  SubScreenPage,
} from "../SubScreenStates.js";
import { AuditCard, bandOf, NoBand, positionLine } from "./FeeAuditCard.js";
import { feeQualityKpis } from "./fee-quality-kpis.js";
import { feeTierSourceOf } from "./fee-tier-source.js";
import { FEE_UNBUILT } from "./fee-unbuilt.js";
import type { SubScreenCopy } from "../SubScreenStates.js";
import type { SimulationRequest } from "../../result/result-params.js";
import type { Bounds } from "../../../../../core/engine/range/bounds.js";
import type { SimParams } from "../../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

const COPY: SubScreenCopy = {
  title: "Fee Quality",
  lede:
    "What the daily model charged this position for one recorded day, against what the trades in that day's tape say the same band actually earned — and how much of the day the tape saw.",
};

export function FeeQualityPage({ query }: { readonly query: string }) {
  // One reader for the whole link. `parseIntelligenceQuery` already answers all three
  // questions — which pool, which position, and whether the position reads — so asking
  // `parsePositionQuery` a second time would be a second opinion about what a legal link is,
  // and it was the wrong one: it demands all seven keys, so it refused the pool-only links
  // the landing page's own cards emit.
  const parsed = parseIntelligenceQuery(query);
  const load = useSnapshotLookup(lookupForScreen(parsed.pool, requestRef(parsed.request)));

  if (parsed.pool === null) return <SubScreenNoPool copy={COPY} />;
  // Checked before any file is read: a position-shaped query with a broken key describes a
  // range nobody can name, so there is nothing worth fetching to answer it.
  if (parsed.problem !== null) {
    return <SubScreenBadLink copy={COPY} pool={parsed.pool} message={parsed.problem} />;
  }
  if (load.status === "loading") {
    return (
      <SubScreenLoading
        copy={COPY}
        pool={parsed.pool}
        message={`Reading the committed snapshot for ${parsed.pool}…`}
      />
    );
  }
  if (load.status === "error") {
    return <SubScreenFailure copy={COPY} pool={parsed.pool} message={load.message} />;
  }

  return <FeeQualityBody snapshot={load.snapshot} request={parsed.request} />;
}

/**
 * The body, once the snapshot is loaded.
 *
 * The band and the parameters are derived together because they must describe one position: a
 * band from one window and a size from another would audit a range nobody configured.
 */
function FeeQualityBody({
  snapshot,
  request,
}: {
  readonly snapshot: Snapshot;
  readonly request: SimulationRequest | null;
}) {
  const params = positionParams(snapshot, request);
  const band = params === null ? null : bandOf(snapshot, params);
  const audit = useFeeAudit(
    band === null || params === null ? null : { snapshot, bounds: band, params },
  );

  return (
    <SubScreenPage>
      <SubScreenHead
        title={COPY.title}
        pool={snapshot.pool.address}
        poolName={snapshot.pool.name}
        lede={COPY.lede}
        subject={<p className="ui-hint">{positionLine(request, band, params)}</p>}
      />
      {params === null || band === null ? (
        <NoBand />
      ) : (
        <AuditedBody
          snapshot={snapshot}
          params={params}
          band={band}
          audit={audit}
          fromLink={request !== null}
        />
      )}
    </SubScreenPage>
  );
}

/** The four figures and the audit card, once a band exists to audit. */
function AuditedBody({
  snapshot,
  params,
  band,
  audit,
  fromLink,
}: {
  readonly snapshot: Snapshot;
  readonly params: SimParams;
  readonly band: Bounds;
  readonly audit: ReturnType<typeof useFeeAudit>;
  /** `true` when the tier came from the link rather than from the snapshot or the venue table. */
  readonly fromLink: boolean;
}) {
  return (
    <>
      <KpiRow
        items={feeQualityKpis({
          audit,
          feeTier: params.feeTier,
          // Not `snapshot.pool.feeTier?.source`: that field is null for every Solana pool in the
          // committed set, so reading it reported a venue-table tier as unknown provenance.
          feeTierSource: feeTierSourceOf(snapshot, fromLink),
        })}
      />
      <div className="ui-split">
        <AuditCard panel={feeAuditPanel(audit)} band={band} />
        <div className="ui-grid">
          {FEE_UNBUILT.map((entry) => (
            <Unavailable
              key={entry.title}
              title={entry.title}
              icon={entry.icon}
              kind={entry.kind}
              reason={entry.reason}
            />
          ))}
        </div>
      </div>
    </>
  );
}
