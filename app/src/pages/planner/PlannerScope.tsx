/**
 * What the area answers, and what it does not.
 *
 * ## Why this is a disclosure at the bottom of the page
 *
 * The design sheet has no scope block, and the four claims here are not decoration: three of the
 * four nav areas produce a claim about a pool, and Planner produces a receipt for one position on
 * one window. A reader who does not know that reads the verdict as a view on the token. So the
 * claims stay — as a `<details>` under the working composition, where they are one click from the
 * reader who wants them and out of the way of the reader who came to plan a position.
 *
 * A `dl` because these are four named limits rather than a paragraph: the reader scans for the one
 * that matters to them. Each line is a fact about Planner's scope, and none of them is a caveat
 * added to soften a figure — the figures have their own.
 */
export function PlannerScope() {
  return (
    <details className="planner-scope">
      <summary className="planner-scope__summary">What Planner does, and does not</summary>
      <dl className="planner-scope__list">
        <div className="planner-scope__item">
          <dt>One pool, one window</dt>
          <dd>Every run is a single position on a single committed snapshot.</dd>
        </div>
        <div className="planner-scope__item">
          <dt>No live data</dt>
          <dd>The screens read committed files. Nothing here calls the API or places an order.</dd>
        </div>
        <div className="planner-scope__item">
          <dt>No view on the token</dt>
          <dd>
            The verdict is about the range you drew, never about whether the asset is worth
            holding.
          </dd>
        </div>
        <div className="planner-scope__item">
          <dt>Authorization decides the run</dt>
          <dd>
            Sizing always works. Running needs a pool the committed registry authorises, and
            that decision is made before the form is filled in.
          </dd>
        </div>
      </dl>
    </details>
  );
}
