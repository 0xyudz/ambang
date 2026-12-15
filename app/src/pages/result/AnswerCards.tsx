/**
 * The two result cards the mockup draws side by side, plus the figure table under them.
 *
 * ## Why this is its own module
 *
 * `ResultCard` decides the order of the whole screen — verdict, inputs, the two answer cards, the
 * figure table, the absent panels, the qualifications, the links, the receipt. That order is the
 * argument the page makes, and it is worth being able to read in one screenful. The JSX for the
 * cards themselves is four elements of markup and their reasoning, which pushed the render past
 * the function budget and buried the order it exists to state.
 *
 * ## Why the figure table is a card of its own
 *
 * The mockup's "Detailed Breakdown" slot holds a table of the numbers behind the picture above it.
 * This is Ambang's version: every figure the card claims, each with the sentence that says what it
 * assumes. It is the panel a reader opens when they want to check the chart rather than look at
 * it, so it is a surface with a heading rather than seven loose rows.
 */
import { Icon } from "../../components/Icon.js";
import { BreakdownCard } from "./BreakdownCard.js";
import { PerformanceCard } from "./PerformanceCard.js";
import { ResultFigures } from "./ResultFigures.js";
import type { FiguresView } from "./figures-view.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";

export function AnswerCards({
  output,
  view,
}: {
  readonly output: SimulateOutput;
  readonly view: FiguresView;
}) {
  return (
    <>
      {/*
        Both cards are drawn from figures already on the page — the chart from the engine's own
        `DailyRow[]`, the ring from the identity `fee.mid = |il| + costs + net` — so neither
        introduces a measurement the reader has not already been given. They sit *above* the
        figure table because they are the answer; everything below is the audit of it.

        `ui-split--aside` is the design's 7:5 ratio rather than the default 2:1: the ring plus its
        four legend rows needs about 42% of the row before the labels start wrapping mid-word.
      */}
      <div className="ui-split ui-split--aside">
        <PerformanceCard output={output} kpis={view.kind === "ready" ? view.kpis : null} />
        <BreakdownCard output={output} />
      </div>

      <section className="ui-card" aria-labelledby="figures-heading">
        <div className="ui-card__head">
          <h2 className="ui-card__title" id="figures-heading">
            <span className="ui-card__icon" aria-hidden="true">
              <Icon name="grid" />
            </span>
            Every figure, with the assumption under it
          </h2>
        </div>
        <ResultFigures view={view} />
      </section>
    </>
  );
}
