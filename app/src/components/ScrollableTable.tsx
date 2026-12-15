/**
 * A horizontally scrollable home for a wide data table.
 *
 * ## Why a wrapper component and not just a CSS rule
 *
 * A table that is wider than its container has to scroll, and a scrollable region that
 * contains no focusable element cannot be scrolled with a keyboard alone. WCAG 2.1.1 is
 * explicit about this: a keyboard-only reader who cannot reach the region cannot read the
 * columns that are off-screen. So the scroll container needs `tabindex="0"` to be
 * focusable, and it needs an accessible name so a screen reader announces *which* region
 * gained focus rather than an anonymous box.
 *
 * Those three attributes (`tabindex`, `role="region"`, `aria-label`) have to agree with
 * each other, and they have to be on the same element that carries `overflow-x`. Putting
 * them in one component means a caller cannot ship a scroll container that forgot one.
 *
 * ## Why the label is required and not optional
 *
 * "Scrollable region" is not a name. A screen reader announces the label, so two tables on
 * one page must be distinguishable by it — otherwise a reader hears "region" twice and
 * cannot tell which one they are in. Making it a required prop forces the caller to say
 * what the table is, which they already know.
 *
 * ## What this deliberately does not do
 *
 * - It does not set `overflow: hidden` or clamp the table's width. The columns stay at
 *   their natural size; the container scrolls. Truncating a financial figure to make it
 *   fit would be hiding the data the page exists to show.
 * - It does not add a `max-height`. A vertical scrollbar inside the wrapper would trap the
 *   page's own scrolling on a phone, which is worse than the problem it solves.
 * - It does not put the wrapper inside the `<table>`. The table keeps its own semantics;
 *   the wrapper is its parent and contributes nothing to the accessibility tree except the
 *   named region.
 *
 * The `scrollable-table` class in `system.css` supplies the visual frame (border, radius,
 * background) and the `overflow-x: auto`. Keeping the frame on the wrapper rather than the
 * table means the border stays put while the table scrolls underneath it, instead of
 * scrolling away with the content.
 */

export function ScrollableTable({
  label,
  className,
  children,
}: {
  /** What this table is, announced when the region takes focus. Required. */
  readonly label: string;
  /** Extra classes for the wrapper, for spacing that is page-specific. */
  readonly className?: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div
      className={className === undefined ? "scrollable-table" : `scrollable-table ${className}`}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      {children}
    </div>
  );
}
