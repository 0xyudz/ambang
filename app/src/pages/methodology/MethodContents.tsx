import { METHOD_SECTIONS } from "./toc.js";

/**
 * The contents of this page, for a reader who arrived to check one thing.
 *
 * ## Why the page needs one
 *
 * Six sections and roughly nine screens of scrolling on a phone: a reader who wants the
 * limitations has to pass the formulas, the assumptions and the refusals first. The
 * contents is the shortest path to a section, not a decorative summary.
 *
 * ## Why it is a `<nav>` with its own label
 *
 * A `<nav>` is a landmark, so a screen reader can jump straight to it, and the label
 * distinguishes it from the site's main navigation. The list is a plain `<ol>` because
 * the order of the sections is an argument the page is making.
 *
 * ## Why the click is handled rather than left to the browser
 *
 * See `toc.ts`: a bare fragment href would set the hash to a value `parseRoute` reads as
 * Discover. The handler scrolls instead, and moves focus to the heading so the keyboard
 * reader continues from the section they asked for rather than from the top of the page.
 * `focus({ preventScroll: true })` because the scroll is already in progress.
 */
export function MethodContents() {
  return (
    <nav className="method__toc" aria-labelledby="method-toc-heading">
      <h2 className="method__toc-title" id="method-toc-heading">
        On this page
      </h2>
      <ol className="method__toc-list">
        {METHOD_SECTIONS.map((section) => (
          <li key={section.id} className="method__toc-item">
            <a
              className="method__toc-link"
              href="#/methodology"
              onClick={(event) => jumpTo(event, section.id)}
            >
              {section.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * Scroll to a section and put focus on it.
 *
 * `scrollIntoView` is given `start`, and the heading carries `scroll-margin-top` in
 * `trust.css`, so the heading is not flush against the top edge of the viewport. The
 * target is made focusable for the duration of the jump with `tabIndex="-1"`; that is the
 * standard way to focus a heading without adding it to the tab order permanently.
 */
function jumpTo(event: React.MouseEvent<HTMLAnchorElement>, id: string): void {
  const target = document.getElementById(id);
  if (target === null) return;

  event.preventDefault();
  target.scrollIntoView({ block: "start" });
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
}
