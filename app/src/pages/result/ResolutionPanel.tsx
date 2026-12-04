/**
 * The Resolution Gap panel: the same position measured twice.
 *
 * ## Why this is a separate block rather than two more figures
 *
 * The card's seven figures each answer "what is this position's number". This
 * panel answers a different question — "how much does that number depend on how
 * finely the price was watched" — and its finding is a *pair* of values that only
 * means something together. Rendering the two exit counts as two figures would put
 * `1` and `6` in a column with no way to see they describe one position.
 *
 * ## Why the lines do not reuse the figure class
 *
 * `.assumption` is the class the card's figure lines use, and
 * `tests/unit/app/result/result-card-render.test.tsx` counts those lines to prove
 * that seven figures produce seven claims. Adding panel lines under the same class
 * would make that count a number nobody can interpret — the test would have to be
 * loosened exactly when it is most useful. The panel gets its own class with the
 * same typography, so both counts stay meaningful.
 *
 * ## Why the disclosure is a heading and not a footnote
 *
 * The claim is strong: on the committed data the daily series undercounts exits on
 * every pool tested, and on one position it reports a profit where the hourly
 * series reports a loss. A reader who found that sentence without knowing the
 * hourly arm is itself a lower bound would conclude the hourly number is the
 * truth. It is not — an exit inside a single hour is invisible to hourly candles
 * too — so the limitation is stated above the lines, not below them.
 *
 * ## Why the tax block sits here
 *
 * `rebalanceCost / fee.mid` is the ratio that decides whether a position pays for
 * its own maintenance, and it is the term the missed exits move most. Putting it
 * next to the gap makes the connection visible; putting it among the seven figures
 * would separate two halves of one story.
 */
import type { ResolutionLine, ResolutionPanel as Panel } from "./resolution-lines.js";

export function ResolutionPanel({ panel }: { readonly panel: Panel }) {
  return (
    <section className="resolution" aria-labelledby="resolution-heading">
      <h2 className="resolution__heading" id="resolution-heading">
        Resolution gap
      </h2>
      <p className="resolution__disclosure">
        Daily closes cannot see an exit that reverses inside the same day. The hourly
        arm below is a finer reading of the same position, and still a lower bound: an
        exit inside a single hour is invisible to it too.
      </p>

      <LineList lines={panel.gap} label="Same position, two resolutions" />

      <h2 className="resolution__heading">Rebalance tax</h2>
      <LineList lines={panel.tax} label="Fee against the cost of staying in range" />
    </section>
  );
}

function LineList({
  lines,
  label,
}: {
  readonly lines: readonly ResolutionLine[];
  readonly label: string;
}) {
  return (
    <div className="resolution__group" aria-label={label}>
      {lines.map((line) => (
        <p
          key={line.key}
          className={
            line.kind === "unavailable"
              ? "resolution__line resolution__line--missing"
              : "resolution__line"
          }
        >
          {line.text}
        </p>
      ))}
    </div>
  );
}
