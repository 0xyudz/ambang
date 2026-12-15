/**
 * What was recorded about one pool, and what Ambang can do with it.
 *
 * ## Why this is the card *without* the action
 *
 * The Discover card ends in a way in: "View pool details" and, when authorised, "Analyze
 * in Planner". On the pool's own page both of those would be a link to the page the
 * reader is already reading, so the record renders the same head and the same five
 * figures and stops. The capability is *not* dropped - it is the first thing under the
 * name, exactly as on the card - because a reader who arrived from a bookmark has not
 * seen it before.
 *
 * ## Why the record takes the row rather than a snapshot
 *
 * A snapshot alone cannot say whether Ambang may simulate the pool: that is a
 * classification over the registry evidence, not a field in the file. Taking the row
 * means this component cannot accidentally render a pool as simulatable on the strength
 * of a snapshot it read itself.
 *
 * ## Why the figures are in the same order as the card
 *
 * TVL, volume, fee, history, age. A reader who came from Discover is scanning for the
 * number they saw there, and moving it makes them re-find it.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { PoolLogos } from "../../components/PoolLogos.js";
import { RuleLine } from "../../components/RuleLine.js";
import { capabilityDetail } from "../../state/capability.js";
import { FigureItem, VOLUME_HINT } from "./figure-item.js";
import { ageFigure, feeParts, tvlFigure, volumeFigure } from "./figures.js";
import { dexLabel, mechanismWord } from "./card-links.js";
import type { DiscoverRow } from "./discover-rows.js";

export function PoolRecord({
  row,
  /** `true` in Basic view: the rule sentence is the technical detail behind the state. */
  showRule,
}: {
  readonly row: DiscoverRow;
  readonly showRule: boolean;
}) {
  const { entry, snapshot, capability } = row;
  const fee = feeParts(snapshot);

  return (
    <article className={`ui-card pool-card pool-card--${capability.state}`}>
      <header className="ui-card__head">
        <h2 className="ui-card__title">
          <PoolLogos pool={entry.pool} />
          {entry.name}
        </h2>
        <p className="pool-card__venue">
          {dexLabel(entry.dex)} · {mechanismWord(snapshot?.pool.type ?? null)}
        </p>
        <CapabilityStatus state={capability.state} />
      </header>

      <p className="pool-card__detail">{capabilityDetail(capability)}</p>
      {showRule ? <RuleLine capability={capability} className="pool-card__rule" /> : null}

      <div className="ts-comp pool-card__figures">
        <FigureItem label="TVL" figure={tvlFigure(snapshot)} />
        <FigureItem label="24h volume" figure={volumeFigure(snapshot)} hint={VOLUME_HINT} />
        <FigureItem label="Fee tier" figure={fee.figure} note={fee.note} wide />
        <FigureItem label="History" figure={`${entry.candles} days`} />
        <FigureItem label="Pool age" figure={ageFigure(snapshot)} />
      </div>
    </article>
  );
}
