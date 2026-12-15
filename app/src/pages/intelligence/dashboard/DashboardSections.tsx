/**
 * The six named sections, and their index, inside the dashboard's disclosure.
 *
 * ## Why the sections still exist
 *
 * The design has no such list, and the previous page was nothing but this list. Neither answer is
 * right on its own: the design's bands are the page, and the sections are the argument in full —
 * twelve cards, each with its own figure, its reading and its caveat. Deleting them to match a
 * mockup would delete evidence; drawing them first would bury the two real charts the page can draw
 * behind a column of prose. So they live here, one click from the reader who wants them.
 *
 * ## Why the index is a `<nav>` and not a row of anchors
 *
 * `parseRoute` reads a bare `#section-id` as a route change, so a fragment href would throw the
 * reader onto Discover. The index therefore carries the page's own query and scrolls on click,
 * exactly as it did when it was the top of the page.
 */
import { DashboardCardView } from "./DashboardCardView.js";
import type { DashboardSection, SectionNotice } from "./dashboard-types.js";
import type { EvidenceTarget } from "../useEvidenceOpener.js";

export function DashboardSections({
  sections,
  query,
  onOpenEvidence,
}: {
  readonly sections: readonly DashboardSection[];
  /** The route's own query string, so the index links stay on this pool. */
  readonly query: string;
  readonly onOpenEvidence: (id: EvidenceTarget) => void;
}) {
  return (
    <div className="dash-sections">
      <SectionIndex sections={sections} query={query} />
      {sections.map((section) => (
        <DashboardSectionView
          key={section.id}
          section={section}
          onOpenEvidence={onOpenEvidence}
        />
      ))}
    </div>
  );
}

function SectionIndex({
  sections,
  query,
}: {
  readonly sections: readonly DashboardSection[];
  readonly query: string;
}) {
  return (
    <nav className="dash-index" aria-labelledby="dash-index-heading">
      <h3 className="dash-index__title" id="dash-index-heading">
        On this dashboard
      </h3>
      <ol className="dash-index__list">
        {sections.map((section) => (
          <li key={section.id} className="dash-index__item">
            <a
              className="dash-index__link"
              href={intelligenceHref(query)}
              onClick={(event) => jumpToSection(event, section.id)}
            >
              {section.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * This page's address, with its query reattached.
 *
 * A query of `""` is the bare route — the nav links there, and `#/intelligence?` with a trailing
 * separator would be a different string for the same page.
 */
function intelligenceHref(query: string): string {
  return query === "" ? "#/intelligence" : `#/intelligence?${query}`;
}

/**
 * Scroll to a section and put focus on its heading.
 *
 * `preventDefault` comes before the lookup: when the target is absent the handler must scroll
 * nowhere rather than fall through to the browser following the href, which would be a full route
 * change back to the top of the page.
 */
function jumpToSection(event: React.MouseEvent<HTMLAnchorElement>, id: string): void {
  event.preventDefault();

  const target = document.getElementById(`dash-${id}-heading`);
  if (target === null) return;

  target.scrollIntoView({ block: "start" });
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

/** One section: its heading, its lede, its notice and its cards. */
function DashboardSectionView({
  section,
  onOpenEvidence,
}: {
  readonly section: DashboardSection;
  readonly onOpenEvidence: (id: EvidenceTarget) => void;
}) {
  const headingId = `dash-${section.id}-heading`;

  return (
    <section className="dash-section" aria-labelledby={headingId}>
      <header className="dash-section__head">
        <h3 className="dash-section__title" id={headingId}>
          {section.title}
        </h3>
        <p className="dash-section__lede">{section.lede}</p>
      </header>
      <SectionNoticeView notice={section.notice} />
      <div className="dash-section__grid">
        {section.cards.map((card) => (
          <DashboardCardView key={card.key} card={card} onOpenEvidence={onOpenEvidence} />
        ))}
      </div>
    </section>
  );
}

/**
 * A refusal, announced once above the cards it applies to.
 *
 * `role="alert"` because it is G-7's first case: a statement about why the reader cannot do the
 * thing they came for. It is not lime, because a refusal grants no action.
 */
function SectionNoticeView({ notice }: { readonly notice: SectionNotice | null }) {
  if (notice === null) return null;

  return (
    <div className="run-notice run-notice--refused" role="alert">
      <p className="run-notice__reason">{notice.reason}</p>
      {notice.missing === null ? null : <p className="run-notice__missing">{notice.missing}</p>}
    </div>
  );
}
