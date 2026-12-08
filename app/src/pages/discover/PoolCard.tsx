/**
 * One pool in Discover, as a card.
 *
 * ## Why the card is not a link
 *
 * It carries a link to the pool's own page *and* an action whose availability depends on
 * the classification. An `<a>` wrapping both would nest an anchor inside an anchor when
 * the pool is simulatable, and would make the disabled state a link that navigates
 * somewhere it just said it could not go. So the card is a container, the name is the
 * link, and the action is its own element.
 *
 * ## Why the action is absent rather than disabled-and-mysterious
 *
 * A greyed `Analyze in Planner` with no explanation is the most common way a product
 * wastes a reader's time. Here the action exists only when a classification authorised
 * the engine; otherwise the card prints the state, the sentence and the rule id. There
 * is no element that looks like a door and does not open.
 *
 * ## Why the capability is stated before the figures
 *
 * The figures describe the pool. The capability describes what Ambang can do with it,
 * and a reader who scans the numbers first will read "Research only" as a footnote. So
 * the state is the first thing under the name, and the detail line says explicitly that
 * a gap in Ambang's evidence is not a verdict on the pool.
 *
 * ## Why the markup is the shared card, not a card of its own
 *
 * `.ui-card`, `.ui-card__head`, the status chip and `.ts-comp` come from `system.css`,
 * `CapabilityStatus.tsx` and `card.css`. This file adds only what is genuinely about a
 * pool: the venue line, the five figures and the leading-edge stripe.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { PoolLogos } from "../../components/PoolLogos.js";
import { RuleLine } from "../../components/RuleLine.js";
import { CAPABILITY_DETAIL, CAPABILITY_LABEL } from "../../state/capability.js";
import { FigureItem, VOLUME_HINT } from "./figure-item.js";
import { ageFigure, feeFigure, tvlFigure, volumeFigure } from "./figures.js";
import { dexLabel, mechanismWord, plannerHref, poolHref } from "./card-links.js";
import type { DiscoverRow } from "./discover-rows.js";

export function PoolCard({ row }: { readonly row: DiscoverRow }) {
  const { entry, snapshot, capability } = row;

  return (
    <article className={`ui-card pool-card pool-card--${capability.state}`}>
      <header className="ui-card__head">
        <h2 className="ui-card__title">
          <PoolLogos pool={entry.pool} />
          <a href={poolHref(entry.pool)}>{entry.name}</a>
        </h2>
        <p className="pool-card__venue">
          {dexLabel(entry.dex)} · {mechanismWord(snapshot?.pool.type ?? null)}
        </p>
        <CapabilityStatus state={capability.state} />
      </header>

      <p className="pool-card__detail">{CAPABILITY_DETAIL[capability.state]}</p>
      <RuleLine capability={capability} className="pool-card__rule" />

      <div className="ts-comp pool-card__figures">
        <FigureItem label="TVL" figure={tvlFigure(snapshot)} />
        <FigureItem label="24h volume" figure={volumeFigure(snapshot)} hint={VOLUME_HINT} />
        <FigureItem label="Fee tier" figure={feeFigure(snapshot)} />
        <FigureItem label="History" figure={`${entry.candles} days`} />
        <FigureItem label="Pool age" figure={ageFigure(snapshot)} />
      </div>

      <footer className="ui-card__foot">
        <a className="pool-card__open" href={poolHref(entry.pool)}>
          View pool details
        </a>
        <PlannerAction row={row} />
      </footer>
    </article>
  );
}

/**
 * The one action, present only when the engine may run.
 *
 * The href is the configurator's own `#/size?pool=…`, so the Planner receives the pool
 * exactly as it does from every other entry point. Nothing here builds a simulation
 * link: sizing is a decision the reader makes on the Planner screen.
 */
function PlannerAction({ row }: { readonly row: DiscoverRow }) {
  if (row.capability.state !== "simulation-available") {
    return (
      <p className="pool-card__unavailable">
        No simulation link: {CAPABILITY_LABEL[row.capability.state].toLowerCase()}.
      </p>
    );
  }

  return (
    <a className="pool-card__action" href={plannerHref(row.entry.pool)}>
      Analyze in Planner
    </a>
  );
}
