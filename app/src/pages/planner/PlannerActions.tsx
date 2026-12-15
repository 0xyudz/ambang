/**
 * The sheet's "Quick Actions" panel: the three other places this pool can be read.
 *
 * ## Why these three and not the sheet's labels
 *
 * The sheet offers "View Pool Details", "Compare Strategies" and "Check Historical Data". Two of
 * those do not exist in this build: there is no strategy comparison screen, and the strategy
 * autopsy module takes a *result* rather than a pool, so a link here would open a page that says it
 * has nothing to read. The three printed are the real doors from a pool: its own page, the
 * Intelligence landing page carrying this pool, and the historical module for it.
 *
 * ## Why every door names its destination
 *
 * A row of three links that all say "open" is a menu a reader has to guess from. Each row carries
 * the screen's own name and the one sentence saying what is behind it, so the choice is made from
 * the page rather than by clicking twice.
 */
import { Icon } from "../../components/Icon.js";
import { intelligenceHref } from "../intelligence/intelligence-links.js";
import { poolHref } from "../discover/card-links.js";

export function PlannerActions({ pool }: { readonly pool: string }) {
  return (
    <section className="ui-card planner-actions" aria-labelledby="planner-actions-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="planner-actions-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="grid" />
          </span>
          Quick actions
        </h2>
      </div>

      <ul className="planner-actions__list">
        {actionsFor(pool).map((action) => (
          <li className="planner-actions__item" key={action.href}>
            <a className="planner-actions__link" href={action.href}>
              <span className="planner-actions__label">{action.label}</span>
              <span className="planner-actions__detail">{action.detail}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Action = { readonly label: string; readonly detail: string; readonly href: string };

function actionsFor(pool: string): readonly Action[] {
  return [
    {
      label: "Open the pool page",
      detail: "Identity, the recorded series, the evidence scans and every committed day.",
      href: poolHref(pool),
    },
    {
      label: "Research this pool in Intelligence",
      detail: "Concentration, fee quality, volume by price and coverage, for this pool.",
      href: intelligenceHref(pool),
    },
    {
      label: "Check the historical record",
      detail: "What the snapshot actually holds over the window a run would replay.",
      href: `#/research-historical/${encodeURIComponent(pool)}`,
    },
  ];
}
