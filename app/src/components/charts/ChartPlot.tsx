/**
 * The scrollable box a chart's drawing sits in.
 *
 * ## Why the overflow is here and not on `.chart`
 *
 * A chart is drawn in a fixed `760 x 360` viewBox and scaled to its element's width. That is
 * what makes the geometry testable and the pointer maths one division (see
 * `chart-geometry.ts`) — but it also means the *text* scales with the drawing. Measured at
 * 390px, the plot box is 290px wide, so the scale factor is 0.38 and an 11-unit axis label
 * paints at **4.2px**. A price axis whose labels cannot be read is not a smaller version of the
 * chart, it is a picture with no numbers on it.
 *
 * So below the breakpoint the drawing keeps a width its labels are legible at and this box
 * scrolls. The overflow used to live on `.chart`, which also contains the `<figcaption>` — so
 * the caption was inside the scrolling content and slid out of view to the left as soon as the
 * reader swiped the plot. Putting the scroll on a wrapper that holds only the `<svg>` keeps the
 * frame, the border radius and the caption still while the drawing moves.
 *
 * ## Why the region is focusable and named
 *
 * A scrollable region with no focusable descendant cannot be scrolled by a keyboard, which is
 * the same defect `ScrollableTable` exists to prevent. So this carries the three attributes
 * that have to agree — `role="region"`, `aria-label`, `tabIndex` — on the one element that
 * carries the `overflow-x`.
 *
 * The label is the chart's own summary rather than "chart": a screen reader announces the name
 * when the region takes focus, and two charts on one page must be distinguishable by it.
 *
 * ## Why the profile chart ends up with two tab stops
 *
 * `PeriodProfileChart`'s `<svg>` is itself focusable, because arrow keys move the selected
 * width. That gives one chart two stops: the region (which scrolls the overflow) and the
 * drawing (which selects a period). They do different things, so collapsing them would either
 * lose the keyboard scroll or lose the selection.
 */
export function ChartPlot({
  label,
  children,
}: {
  /** What this chart is. Announced when the scroll region takes focus. Required. */
  readonly label: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="chart__plot" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
