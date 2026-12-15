/**
 * The design's "Market Concentration" panel: a ring of the reserve shares, and the index over them.
 *
 * ## Why the heading is the design's and the subject is the exit
 *
 * The design's ring divides a market between competitors. Ambang has no market denominator — it
 * reads the pools that pair one token against a stablecoin, which is an *exit* set. So the card
 * keeps the design's slot, and its subtitle, its centre label and its fact rows all name the exit.
 * A ring headed "Top 3 Pools · 68.4%" with no qualifier would be a market-share claim this
 * deployment never measured.
 *
 * ## Why the ring is drawn from the panel's rows and not from the scan
 *
 * `exitPanel` computes each route's share beside the verdict sentence, and `concentrationReading`
 * turns those same rows into slices. Recomputing `reserve / total` here would be a second
 * interpretation of one measurement, which is what `exit-lines.ts` exists to prevent.
 *
 * ## Why the card draws its own key rather than using the ring's legend
 *
 * `Donut`'s legend puts the swatch, the label, the figure and the share on one line beside the
 * ring. That is right where the labels are short — "Top 1", "Others". These labels are
 * `meteora · 13MEx6…`, because a route has to be identified by venue *and* address, and in a
 * 356px card the legend column is 134px wide: measured in the browser, every legend row was
 * 399px tall and the address broke one character per line. So the key is drawn here, under the
 * ring at the card's full width, and it still carries all three of the slice's facts — label,
 * reserve and share — which is what the caller of a bare ring owes its reader.
 *
 * ## Why the door to the sub-screen is on this card
 *
 * The sub-screen is a whole page with the index, the route table and the four panels this build
 * cannot fill. It used to be reachable from a list of four cards at the foot of Intelligence,
 * which printed the same four subjects a second time — the card above already says what the
 * ring says, and the list repeated it. The door therefore lives on the card whose subject the
 * screen continues, so the four destinations stay reachable without the page saying one thing
 * twice.
 */
import { Donut } from "../../../components/charts/Donut.js";
import { Icon } from "../../../components/Icon.js";
import { CardDoor } from "./CardDoor.js";
import { panelSentence } from "./dashboard-text.js";
import type { AnalysisPosition } from "../intelligence-steps.js";
import type { DonutSlice } from "../../../components/charts/Donut.js";
import type { ConcentrationReading } from "./dashboard-panels.js";
import type { ExitPanel } from "../../exit/exit-lines.js";

/** The card's standing caveat, printed whether or not a ring could be drawn. */
const RESERVE_NOTE =
  "Reserve is not depth and a reserve share is not a trading share. The scan is bounded by its " +
  "page limit, so every share here is a maximum.";

export function ConcentrationCard({
  reading,
  panel,
  pool,
  position,
}: {
  readonly reading: ConcentrationReading | null;
  readonly panel: ExitPanel;
  /** The pool the door below the card carries, so the sub-screen opens on this subject. */
  readonly pool: string;
  /** The band the reader arrived with, or `null`; see `subScreenDoorHref`. */
  readonly position: AnalysisPosition | null;
}) {
  return (
    <section className="ui-card intel-card" aria-labelledby="intel-concentration-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="intel-concentration-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="pie" />
          </span>
          Market Concentration
        </h2>
        <span className="ui-tag">exit reserve</span>
      </div>

      {reading === null ? (
        <p className="ui-hint ui-hint--muted">
          {panelSentence(panel.lines[0]?.text ?? "Nothing was recorded for this measurement.")}
        </p>
      ) : (
        <RingBody reading={reading} />
      )}

      <p className="ui-hint ui-hint--muted">{reading?.verdict ?? RESERVE_NOTE}</p>

      <CardDoor
        screen="intelligence-concentration"
        label="Open Market Concentration"
        pool={pool}
        position={position}
      />
    </section>
  );
}

/** The ring, its centre, the key to its arcs and the index figures under them. */
function RingBody({ reading }: { readonly reading: ConcentrationReading }) {
  return (
    <>
      <Donut
        showLegend={false}
        slices={reading.slices}
        summary={
          `The stable-exit reserve of this token, divided among the ${String(
            reading.slices.length,
          )} largest routes the scan observed. The ring is reserve shares, not a market share.`
        }
        centre={
          <>
            <span className="donut__value">{reading.centreValue}</span>
            <span className="donut__label">{reading.centreLabel}</span>
          </>
        }
      />

      <RingKey slices={reading.slices} />

      <dl className="intel-facts">
        {reading.facts.map((fact) => (
          <div key={fact.label} className="intel-facts__row">
            <dt className="intel-facts__label">{fact.label}</dt>
            <dd className="intel-facts__value num">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/**
 * The arcs as rows: the same swatch the ring draws, the route, its reserve and its share.
 *
 * The swatch classes are `charts.css`'s own, so an arc and its row cannot drift to different
 * colours. The label is shortened only for display — the full text stays in `title`, which is a
 * second place to read it and never the only one.
 */
function RingKey({ slices }: { readonly slices: readonly DonutSlice[] }) {
  return (
    <ul className="intel-ring-key">
      {slices.map((slice, index) => (
        <li key={slice.key} className="intel-ring-key__row">
          <span
            className={`donut__swatch donut__swatch--${String(Math.min(index + 1, 4))}`}
            aria-hidden="true"
          />
          <span className="intel-ring-key__label">{slice.label}</span>
          <span className="intel-ring-key__value num">{slice.value}</span>
          <span className="intel-ring-key__share num">{slice.share ?? "\u2014"}</span>
        </li>
      ))}
    </ul>
  );
}
