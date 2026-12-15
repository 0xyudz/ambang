/**
 * Section 1: what the engine computes, with the formulas and the CLMM figure.
 *
 * ## Why the prose comes before the formulas
 *
 * A reader who meets `IL = 2·sqrt(k)/(1+k) - 1` first has to reverse-engineer what the
 * product does from its algebra. The two paragraphs say it in words — replay a
 * position against recorded candles, sum the fee, the loss and the costs — and the
 * formulas then state exactly how each term is computed.
 *
 * ## Why the entry-price rule is stated here
 *
 * It is the single most surprising decision in the engine: the range is centred on the
 * first close of the window, not on today's price. A reader who assumed otherwise
 * would read every bound on the site as wrong. It gets its own paragraph rather than
 * a clause.
 */
import { Formula } from "./Formula.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { formulas } from "./formulas.js";
import type { Formula as FormulaText } from "./formula-types.js";

export function MethodComputes() {
  const items = formulas({
    weights: APP_CONFIG.score.weights,
    tvlBand: APP_CONFIG.tvlBand,
  });

  return (
    <section className="method" aria-labelledby="computes-heading">
      <h2 id="computes-heading">What Ambang computes</h2>
      <p>
        Ambang takes one position — a pool, a size, a half-width, a lookback window and a
        fee tier — and replays it against the pool's recorded daily candles. For each day
        it asks whether the price was inside the range, how much fee the position would
        have earned that day, and what the position would be worth against simply holding
        the tokens. The summary is the sum over the window: fee earned, impermanent loss,
        what entering and exiting cost, and the net of all three.
      </p>
      <p>
        The range is centred on the <strong>entry price</strong> — the first close of the
        window, not today's price — because the question is about the position you would
        actually have entered, not one centred on a price you never paid.
      </p>
      <p>
        One simulation is one window, and one window is the thing the stability screen exists
        to distrust. So the same function is re-run from <strong>every starting point the
        snapshot holds</strong>, at five period lengths, and the screen reports the share of
        starts that ended ahead after costs. That is the product's central claim; the rest
        of this page is how each of its terms is computed.
      </p>
      <ul className="method__formulas">
        {items.map((item) => (
          <FormulaBlock key={item.id} item={item} />
        ))}
      </ul>
      <Formula />
    </section>
  );
}

function FormulaBlock({ item }: { readonly item: FormulaText }) {
  return (
    <li className="method__formula">
      <h3 className="method__formula-label">{item.label}</h3>
      {/*
       * D2: at 360px this expression is wider than its container and scrolls. A
       * scrollable region with no focusable child cannot be scrolled by keyboard, so it
       * carries the same three attributes `ScrollableTable` documents: `tabindex="0"` to
       * be reachable, `role="region"` to be announced as a region, and a label so a
       * reader hearing "region" knows which formula they landed in. The label names the
       * formula rather than saying "scrollable region", which is not a name.
       */}
      <pre
        className="method__expression"
        role="region"
        aria-label={`${item.label} formula`}
        tabIndex={0}
      >
        <code>{item.expression}</code>
      </pre>
      <p className="method__note">{item.note}</p>
    </li>
  );
}
