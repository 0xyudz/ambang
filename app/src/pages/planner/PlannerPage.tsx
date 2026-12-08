import { FocusPoolBanner } from "../context/FocusPoolBanner.js";
import { StepList } from "../context/StepList.js";
import { plannerSteps } from "./planner-steps.js";
import { useFocusPool } from "../context/useFocusPool.js";
import { intelligenceHref } from "../intelligence/intelligence-links.js";

/**
 * Planner: the two-step path from a pool to a receipt.
 *
 * ## Why this page exists rather than the nav linking straight to the configurator
 *
 * The configurator is a form. A reader who clicks `Planner` wants to know what Planner
 * is for before they are handed four inputs, and — on this repository — that the pool
 * they will be offered cannot be simulated at all. The landing page states both, and
 * then offers the one door that does work.
 *
 * ## Why the pool is printed
 *
 * The sizing screen falls back to the newest snapshot when the link names none, so the
 * landing page resolves the same file and names it. A reader who clicks through then
 * sees the pool they were shown, not whichever one happened to load.
 */
export function PlannerPage() {
  const focus = useFocusPool(null);
  const capability = focus.status === "ready" ? focus.capability : null;
  const pool = focus.status === "ready" ? focus.entry.pool : null;

  return (
    <section className="section-page">
      <header className="ui-page-head">
        <p className="ui-eyebrow">Planner</p>
        <h1 className="ui-page-head__title">From a pool to a receipt</h1>
        <p className="ui-page-head__lede">
          Size a position on one committed snapshot and read what the engine says about it.
          Nothing on these screens calls the API: the parameters travel in the link, and the
          result is a receipt anyone can re-check.
        </p>
      </header>

      <FocusPoolBanner focus={focus} />
      <StepList steps={plannerSteps(pool)} capability={capability} />

      {/*
       * The way across to Intelligence.
       *
       * Planner answers "what would this position return". Intelligence answers "how much of
       * that was the window", which is the next question a reader has and a different one from
       * the two steps above. It is a link and not a third step because the step table is the
       * path from a pool to a receipt, and Intelligence produces no receipt.
       */}
      <p className="section-page__aside">
        <a className="ui-button ui-button--quiet" href={intelligenceHref(pool)}>
          Research this pool in Intelligence
        </a>
      </p>
    </section>
  );
}
