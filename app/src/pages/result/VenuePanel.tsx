/**
 * The venue comparison panel: one position, several venues, no winner.
 *
 * ## Why the heading names the parameters rather than the venues
 *
 * "Compare venues" would invite the reader to ask which one won. The heading states
 * what was held constant — the size, width and window — because that is the only
 * thing that makes the rows comparable at all, and it is the reason the figures can
 * be read side by side without a ranking.
 *
 * ## Why the disclosure is at the bottom and the counts at the top
 *
 * The counts answer "did this work" and belong where the reader starts. The
 * disclosure answers "how much should I trust this" and belongs after the numbers,
 * because a reader who met it first would be reading a caveat before knowing what it
 * qualifies. That is the opposite of the Resolution panel, where the limitation
 * changes what the finding *means* and so comes first.
 *
 * ## Why a refused venue is styled as missing
 *
 * A refused row is not a comparison result. Rendering it in the same weight as a
 * compared row would let "USDT/USDC, different pair" sit in a column of figures as
 * if it were one of them.
 */
import type { VenueLine, VenuePanel as Panel } from "./venue-lines.js";

export function VenuePanel({ panel }: { readonly panel: Panel }) {
  return (
    <section className="venues" aria-labelledby="venues-heading">
      <h2 className="venues__heading" id="venues-heading">
        The same position on other venues
      </h2>
      <p className="venues__disclosure">
        Each row runs the size, width and window above on another pool. Every venue
        charges its own fee tier, and no venue is ranked.
      </p>

      <LineList lines={panel.rows} label="Venue rows" />
      <LineList lines={panel.notes} label="Venue comparison notes" />
    </section>
  );
}

function LineList({
  lines,
  label,
}: {
  readonly lines: readonly VenueLine[];
  readonly label: string;
}) {
  if (lines.length === 0) return null;

  return (
    <div className="venues__group" aria-label={label}>
      {lines.map((line) => (
        <p
          key={line.key}
          className={line.kind === "unavailable" ? "venues__line venues__line--missing" : "venues__line"}
        >
          {line.text}
        </p>
      ))}
    </div>
  );
}
