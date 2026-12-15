/**
 * One dashboard card: what is measured, what was recorded, what it means, how far to trust it.
 *
 * ## Why the card is not itself a link
 *
 * A card that navigates on click is the shape this product avoids: the whole surface looks
 * actionable, a text selection triggers it, and a keyboard reader has to guess that a `div` is a
 * control. The card carries one real `<button>` for the evidence and nothing else is interactive,
 * so the affordance is exactly as large as the thing it does.
 *
 * ## Why the availability line is never collapsed
 *
 * The interpretation and the caveat are the two sentences that stop the figure being over-read,
 * and a caveat behind a disclosure is a caveat the reader will not meet. So both are always
 * visible, and the only thing behind a control is the evidence itself â€” which lives in the
 * Advanced view, where the table, the provenance and the rule ids already are.
 *
 * ## Why the bars are `aria-hidden`
 *
 * Each bar row prints its own label and its own formatted value as text. The track is the same
 * number drawn twice, once visually and once as the string beside it, so announcing the drawing
 * would read every figure twice. The text is the accessible version; the bar is the fast one.
 *
 * ## Why the value has two sizes
 *
 * A measured figure is set at display size because it is the thing the section is scanned for. A
 * state word is not: `Recorded` at 40px is a word shouting, and the coverage section has four of
 * them in a row. `valueKind` says which of the two a card carries, so a phrase is set at reading
 * size while a figure keeps the size that makes the dashboard scannable.
 */
import { Bars } from "../../../components/Bars.js";
import type { DashboardCard } from "./dashboard-types.js";

export function DashboardCardView({
  card,
  onOpenEvidence,
}: {
  readonly card: DashboardCard;
  readonly onOpenEvidence: (id: NonNullable<DashboardCard["detailId"]>) => void;
}) {
  const status = card.valueKind === "status";

  return (
    <article className={`dash-card${card.available ? "" : " dash-card--unavailable"}`}>
      <h3 className="dash-card__title">{card.title}</h3>

      <p className="dash-card__value">
        <span className={status ? "dash-card__figure dash-card__figure--status num" : "dash-card__figure num"}>
          {card.value}
        </span>
        {card.valueNote === null ? null : (
          <span className="dash-card__unit">{card.valueNote}</span>
        )}
      </p>

      <p className="dash-card__reading">{card.interpretation}</p>

      {card.bars.length === 0 ? null : <Bars bars={card.bars} />}

      <p className="dash-card__availability">{card.availability}</p>

      {card.detailId === null ? null : (
        <p className="dash-card__actions">
          <button
            type="button"
            className="ui-button ui-button--quiet dash-card__open"
            onClick={() => onOpenEvidence(card.detailId as NonNullable<DashboardCard["detailId"]>)}
          >
            Open the evidence
          </button>
        </p>
      )}
    </article>
  );
}

