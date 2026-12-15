/**
 * Volume by Price — where one recorded day's volume actually traded.
 *
 * ## Why this screen reads a tape and not a candle series
 *
 * A daily candle says how much traded in a day and gives four prices. It cannot say *where* the
 * volume sat between the low and the high, and that is the whole question a range position asks:
 * the band is a price interval, and a day whose volume all traded at one end of its span is a
 * completely different day for the position from one that traded evenly. Only the trade tape
 * answers it, and the tape is what this screen reads.
 *
 * ## Why a missing recording is the ordinary case
 *
 * Tapes are recorded by hand, one day per pool, because a single busy day costs hundreds of API
 * pages. The committed set holds two. So this screen is usually empty, and it says which of the
 * several reasons applies — no recording for the day, a recording that would not parse, or no
 * daily candle to ask about — rather than showing an empty chart a reader would read as
 * "nothing traded".
 *
 * ## Why the band comes from `previewBounds`
 *
 * The reader's question is "how much traded inside *my* range", so the band has to be the range
 * the engine would use. `previewBounds` calls the same `computeBounds` on the same window the
 * engine calls, so the band is the engine's band without a simulation having run. A screen that
 * issued a run to draw a histogram would be spending the reader's metered quota on a question
 * the engine is not being asked.
 */
import { KpiRow } from "../../../components/Kpi.js";
import { Unavailable } from "../../../components/Unavailable.js";
import { newestCandleDay } from "../../result/audit-day.js";
import { lookupForScreen } from "../../position/catalogue-lookup.js";
import { requestRef } from "../../position/position-link.js";
import { positionParams } from "../../position/position-params.js";
import { useSnapshotLookup } from "../../position/useSnapshotLookup.js";
import { parseIntelligenceQuery } from "../intelligence-query.js";
import { SubScreenHead } from "../SubScreenHead.js";
import {
  SubScreenBadLink,
  SubScreenFailure,
  SubScreenLoading,
  SubScreenNoPool,
  SubScreenPage,
} from "../SubScreenStates.js";
import { useTape } from "./useTape.js";
import { volumeKpis } from "./volume-kpis.js";
import { VOLUME_UNBUILT } from "./volume-unbuilt.js";
import { bandOf, subjectLine } from "./volume-subject.js";
import { ProfileCard } from "./VolumeProfileCard.js";
import type { SubScreenCopy } from "../SubScreenStates.js";
import type { SimulationRequest } from "../../result/result-params.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

const COPY: SubScreenCopy = {
  title: "Volume by Price",
  lede:
    "Where one recorded day's volume actually traded, read from the trade tape rather than from the day's candle — so a band's share of the volume is measured instead of inferred from a high and a low.",
};

export function VolumePage({ query }: { readonly query: string }) {
  // One reader for the whole link. `parseIntelligenceQuery` already answers all three
  // questions — which pool, which position, and whether the position reads — so asking
  // `parsePositionQuery` a second time would be a second opinion about what a legal link is,
  // and it was the wrong one: it demands all seven keys, so it refused the pool-only links
  // the landing page's own cards emit.
  const parsed = parseIntelligenceQuery(query);
  const load = useSnapshotLookup(
    lookupForScreen(parsed.pool, requestRef(parsed.request)),
  );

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

  return <VolumeBody snapshot={load.snapshot} request={parsed.request} />;
}

/**
 * The body, once the snapshot is loaded.
 *
 * The day is the snapshot's own newest candle — the same rule the fee audit uses, and for the
 * same reason: a tape records the day whose candle it compared against, and a day from the URL
 * could name a file the snapshot never covered.
 */
function VolumeBody({
  snapshot,
  request,
}: {
  readonly snapshot: Snapshot;
  readonly request: SimulationRequest | null;
}) {
  const day = newestCandleDay(snapshot);
  const tape = useTape(day === null ? null : { pool: snapshot.pool.address, day });
  const params = positionParams(snapshot, request);
  const band = params === null ? null : bandOf(snapshot, params);

  return (
    <SubScreenPage>
      <SubScreenHead
        title={COPY.title}
        pool={snapshot.pool.address}
        poolName={snapshot.pool.name}
        lede={COPY.lede}
        subject={<p className="ui-hint">{subjectLine(day, request, band, params)}</p>}
      />
      <KpiRow items={volumeKpis({ tape, band })} />

      <div className="ui-split">
        <ProfileCard tape={tape} band={band} day={day} />
        <div className="ui-grid">
          {VOLUME_UNBUILT.map((entry) => (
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
    </SubScreenPage>
  );
}
