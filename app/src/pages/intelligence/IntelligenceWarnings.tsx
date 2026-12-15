/**
 * The page's two warnings, in the two different shapes they need.
 *
 * ## Why these are not one alert
 *
 * They were one `<div role="alert">`, which meant a malformed position link — a documented
 * `#/intelligence?pool=…&date=…` locator that happens to omit `costs` — announced itself as a
 * failure. G-7 rations `role="alert"` to a refusal, a withheld run and a failed load; a note
 * about the reader's own link is none of those, and an alert that fires for an ordinary state
 * teaches the reader to dismiss alerts. So the catalogue failure keeps the alert (it *is* a
 * failed load: the page cannot say whether a scan exists) and the link problem is ordinary
 * content.
 *
 * ## Why the link problem still renders
 *
 * The page must not swallow it: a position-shaped query whose keys are wrong would open the two
 * analysis doors on a different position from the one the link described. The pool is known
 * either way, so the note appears beside the pool's own content rather than replacing it.
 */
export function IntelligenceWarnings({
  lines,
  problem,
}: {
  readonly lines: readonly string[];
  readonly problem: string | null;
}) {
  return (
    <>
      <CatalogueWarnings lines={lines} />
      <LinkProblem problem={problem} />
    </>
  );
}

/**
 * A catalogue read that failed is a sentence, not a silent absence.
 *
 * A malformed `data/exit/index.json` means the page cannot say whether an exit scan exists,
 * which is different from saying it does not. That is a failed load, so it carries `role="alert"`.
 */
function CatalogueWarnings({ lines }: { readonly lines: readonly string[] }) {
  if (lines.length === 0) return null;

  return (
    <div className="intelligence-page__warnings" role="alert">
      {lines.map((line) => (
        <p key={line} className="ui-empty ui-empty--error">
          {line}
        </p>
      ))}
    </div>
  );
}

/** A link this page could not read as a position. Ordinary content, with no role. */
function LinkProblem({ problem }: { readonly problem: string | null }) {
  if (problem === null) return null;

  return (
    <div className="intelligence-page__warnings">
      <p className="ui-hint ui-hint--warning">
        This link names a position Ambang cannot read, so the two analysis screens below are not
        offered on it. {problem}
      </p>
    </div>
  );
}
