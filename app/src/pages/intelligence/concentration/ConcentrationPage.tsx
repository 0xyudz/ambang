/**
 * Market Concentration — how many places this token's stable exit actually runs through.
 *
 * ## Why the title says "Market" and every figure says "exit"
 *
 * The mockup is titled Market Concentration and leads with a market index, a competitor count
 * and a leading venue's share. Ambang has no market-wide denominator: it reads one token's
 * pools that pair it against a stablecoin, and that is an **exit** set, not a market. The
 * screen keeps the mockup's title because that is what the reader clicked, and every card and
 * sentence under it names the exit as its subject — see `concentration-kpis.tsx`, which
 * refuses the market reading in the scope line of all four cards.
 *
 * ## Why the route needs no snapshot
 *
 * The measurement is a property of the token, and the recorded scan is keyed by token mint
 * through the exit catalogue. A pool whose snapshot was never committed can still have a scan,
 * and a page that demanded a snapshot first would hide the one thing it knows how to measure.
 * So this screen resolves the pool to a scan and nothing else.
 *
 * ## Why the bars are the evidence table's own rows
 *
 * `exitPanel` computes each route's share beside the headline sentence, and `Bars` draws the
 * number the row already carries. Recomputing `reserve / total` here would be a second
 * interpretation of one measurement, which is exactly what `exit-lines.ts` exists to prevent.
 */
import { Bars } from "../../../components/Bars.js";
import { Icon } from "../../../components/Icon.js";
import { KpiRow } from "../../../components/Kpi.js";
import { Unavailable } from "../../../components/Unavailable.js";
import { exitPanel } from "../../exit/exit-lines.js";
import { useExitDependency } from "../../exit/useExitDependency.js";
import { parseIntelligenceQuery } from "../intelligence-query.js";
import { shortAddress } from "../dashboard/dashboard-text.js";
import { SubScreenHead } from "../SubScreenHead.js";
import { SubScreenNoPool, SubScreenPage } from "../SubScreenStates.js";
import { concentrationKpis } from "./concentration-kpis.js";
import type { SubScreenCopy } from "../SubScreenStates.js";
import type { ExitPanel } from "../../exit/exit-lines.js";

const COPY: SubScreenCopy = {
  title: "Market Concentration",
  lede:
    "How concentrated this token's stable exit is: the Herfindahl index over the pools that pair it against a stablecoin, how many equally-sized venues that behaves like, and this pool's own share of it. Every figure here is an exit measurement, not a market share.",
};

/** The four panels the mockup draws that no scan in this build can fill. */
const UNBUILT = [
  {
    title: "Market-wide concentration",
    icon: <Icon name="grid" />,
    kind: "no-method" as const,
    reason:
      "Ambang measures one token's stable-exit routes. It has no network-wide or market-wide pool set to index, so there is no market Herfindahl number here — the index in the first card is over the exit routes only.",
  },
  {
    title: "Concentration trend",
    icon: <Icon name="chart" />,
    kind: "no-method" as const,
    reason:
      "A trend needs two or more scans of the same token taken on different days. One scan is recorded per token and the scan carries no history, so a line drawn through it would be one point repeated.",
  },
  {
    title: "Venue market share",
    icon: <Icon name="building" />,
    kind: "no-method" as const,
    reason:
      "Ranking venues by share of a market needs a market denominator, and Ambang has none. The exit shares beside this panel are reserve shares within the stable-exit set, and reserve is not trading volume — a venue's share of reserves is not its share of the market.",
  },
  {
    title: "Top pools by volume, with 24h change",
    icon: <Icon name="layers" />,
    kind: "no-field" as const,
    reason:
      "The pool endpoint publishes a reserve and a 24h volume for one pool, but no 24h change in either. A change column would have to be computed from a previous reading this deployment does not store, so the column would be blank or invented.",
  },
];

export function ConcentrationPage({ query }: { readonly query: string }) {
  const parsed = parseIntelligenceQuery(query);
  // Called with `null` rather than skipped, so the hook order is the same on every route.
  const state = useExitDependency(parsed.pool === null ? null : { pool: parsed.pool });

  if (parsed.pool === null) return <SubScreenNoPool copy={COPY} />;

  return <ConcentrationBody pool={parsed.pool} state={state} />;
}

function ConcentrationBody({
  pool,
  state,
}: {
  readonly pool: string;
  readonly state: ReturnType<typeof useExitDependency>;
}) {
  const panel = exitPanel(state, pool);

  return (
    <SubScreenPage>
      <SubScreenHead title={COPY.title} pool={pool} poolName={null} lede={COPY.lede} />
      <KpiRow items={concentrationKpis(state)} />

      <div className="ui-split">
        <ExitRoutesCard panel={panel} />
        <div className="ui-grid">
          {UNBUILT.map((entry) => (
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

/**
 * The exit routes, as the ranked distribution the index was computed from.
 *
 * The card renders in every state. A vanished card would read as "the exit is fine", so an
 * unmeasured state keeps the slot and prints the panel's own sentence — which is the same
 * wording the Advanced view shows, because it comes from the same builder.
 */
function ExitRoutesCard({ panel }: { readonly panel: ExitPanel }) {
  const bars = panel.rows.map((row) => ({
    key: row.key,
    label: `${row.dex} \u00b7 ${shortAddress(row.key)}`,
    hint: `${row.name} \u2014 ${row.dex} \u2014 ${row.key}`,
    value: row.share,
    pct: row.sharePct,
    emphasis: row.isThisPool,
  }));

  return (
    <section className="ui-card" aria-labelledby="exit-routes-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="exit-routes-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="pie" />
          </span>
          Stable-exit routes
        </h2>
        <span className="ui-tag">Reserve share</span>
      </div>

      {bars.length === 0 ? (
        <p className="ui-hint ui-hint--muted">{firstSentence(panel)}</p>
      ) : (
        <>
          <Bars bars={bars} />
          <p className="ui-hint ui-hint--muted">{panel.rowsCaption}</p>
        </>
      )}

      <p className="ui-hint ui-hint--muted">{panel.disclosure}</p>
    </section>
  );
}

/** The panel's first sentence, which in every non-measured state is the reason. */
function firstSentence(panel: ExitPanel): string {
  return panel.lines[0]?.text ?? "Nothing was recorded for this measurement.";
}
