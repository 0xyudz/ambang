/**
 * The period-profile chart: the SVG shell, the pointer, and the keyboard.
 *
 * ## Why this replaced the heatmap
 *
 * The heatmap drew every width against every period, and the width axis turned out
 * to be monotone on all five fee-tier pools — 0% at ±1% rising without a reversal to
 * 89–100% at ±50%. Eleven columns of a single gradient is a picture whose only
 * reading is "wider", which the product refuses to say. The period axis is the one
 * with structure: on Orca ±15% the profile dips to 82% at 60 days and recovers to
 * 96% at 120, and a reader who entered with a 60-day horizon had a materially
 * different outcome from one who entered with a 120-day horizon.
 *
 * So the width became a **selector** and the period became the axis. The grid is
 * still computed in full — the width selector's numbers come from it — but the
 * picture shows the axis that can change a reader's answer.
 *
 * ## Why the width selector is above the chart rather than inside it
 *
 * A `<select>` inside an SVG is not a thing. More importantly, the choice it makes
 * is "which width am I reading?", which is a question about the whole card, not about
 * one mark on the canvas. Keeping it in the HTML above the chart means the keyboard
 * and screen-reader semantics are the platform's, and the chart stays a picture of
 * one answer.
 *
 * ## Why the chart is still focusable and arrow-driven
 *
 * The selector changes which *width* is drawn. The arrow keys move along the
 * *period* axis, which is how a keyboard reader reads a value off the line without
 * a pointer. Both are needed: the first picks the subject, the second inspects it.
 *
 * ## Why nothing animates
 *
 * An entrance animation delays the number, and the number is the point. There is no
 * transition on any mark and no mount state.
 *
 * ## Why there is no `<figcaption>` and the drawing is wrapped in `ChartPlot`
 *
 * This is the one interactive chart: the `<svg>` is itself focusable because arrow keys move
 * along the period axis. Its summary is its `aria-label`, and the sentences that read it live
 * in `StabilityCard` *after* the figure — the pointer readout, the profile summary and the shape
 * sentence. So the figure holds only the drawing, and there is nothing inside it that has to
 * stay still while the plot scrolls on a narrow screen.
 *
 * `ChartPlot` still wraps it, for two reasons: the scroll region is what makes the minimum
 * width usable on a phone at all, and the `overflow-x` has to sit on an element that does not
 * also hold text the reader needs. Two tab stops result — the region scrolls, the drawing
 * selects — and they do different things, so collapsing them would lose one of the two.
 */
import { CHART_HEIGHT, CHART_WIDTH } from "../../components/charts/chart-geometry.js";
import { ChartPlot } from "../../components/charts/ChartPlot.js";
import { PeriodAxis, PlotFrame, ValueAxis } from "./ProfileAxes.js";
import { ProfileMarks } from "./ProfileMarks.js";
import { slotAtPosition } from "./profile-geometry.js";
import type { PeriodProfile } from "../../../../core/format/period-profile.js";

export type ProfileChartProps = {
  readonly profile: PeriodProfile;
  readonly target: number;
  /** The period slot the reader is on, or `null` before they have chosen one. */
  readonly selected: number | null;
  readonly onSelect: (slot: number | null) => void;
  readonly onKeyDown: (event: React.KeyboardEvent<SVGSVGElement>) => void;
};

export function PeriodProfileChart({
  profile,
  target,
  selected,
  onSelect,
  onKeyDown,
}: ProfileChartProps) {
  return (
    <figure className="chart chart--profile">
      <ChartPlot label={ariaLabel(profile)}>
        <svg
          className="chart__svg profile"
          viewBox={`0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`}
          role="img"
          tabIndex={0}
          aria-label={ariaLabel(profile)}
          onKeyDown={onKeyDown}
          onMouseMove={(event) => onSelect(pointerSlot(event, profile.points.length))}
          onMouseLeave={() => onSelect(null)}
        >
          <ValueAxis />
          <PeriodAxis points={profile.points} />
          <PlotFrame />
          <ProfileMarks points={profile.points} target={target} selected={selected} />
        </svg>
      </ChartPlot>
    </figure>
  );
}

/**
 * Which period slot the pointer is over, or `null` when it is outside the plot.
 *
 * The viewBox has the element's own aspect ratio (see `chart-geometry.ts`), so the
 * scale factor is one division in each direction and no measurement of a content
 * rectangle is needed.
 */
function pointerSlot(
  event: React.MouseEvent<SVGSVGElement>,
  count: number,
): number | null {
  const box = event.currentTarget.getBoundingClientRect();
  if (!(box.width > 0) || !(box.height > 0)) return null;

  return slotAtPosition(
    ((event.clientX - box.left) / box.width) * CHART_WIDTH,
    ((event.clientY - box.top) / box.height) * CHART_HEIGHT,
    count,
  );
}

/**
 * What a screen reader hears instead of the picture.
 *
 * The label carries the profile's own summary rather than a generic description, so
 * the shape is available without sight. It names the width, the spread, and both
 * ends — the same three facts the line shows.
 */
function ariaLabel(profile: PeriodProfile): string {
  const width = `±${String(profile.widthPct)}%`;

  if (profile.measured === 0) {
    return `Survival by period length for ${width}. No period could be measured on this snapshot.`;
  }

  const worst = profile.worst;
  const best = profile.best;
  const ends =
    worst === null || best === null
      ? ""
      : ` Lowest share ${String(Math.round((worst.survival ?? 0) * 100))}% at ${String(worst.windowDays)} days; highest ${String(Math.round((best.survival ?? 0) * 100))}% at ${String(best.windowDays)} days.`;

  return `Survival by period length for ${width}.${ends} The horizontal axis is how long the position was held, not a date.`;
}
