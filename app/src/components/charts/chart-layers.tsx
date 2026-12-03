/**
 * The layers drawn inside a chart's plot area: the series paths and the markers.
 *
 * ## Why these are separate from `LineChart`
 *
 * The chart component owns the frame, the axes, the interaction state and the
 * readout — which is already as much as one function should hold. The two layers
 * here are pure geometry with no state, so they can be read as "what is drawn"
 * rather than "what happens". It also keeps the file under the size budget the
 * linter enforces, without splitting anything that belongs together.
 *
 * ## Why the marker height is looked up by series id
 *
 * A marker names the series it belongs to. Looking it up by colour would break the
 * day two series share a colour, and the failure would be a dot on the wrong line
 * with no error anywhere. A marker whose series or width is absent is dropped rather
 * than drawn at zero, because a dot at the axis floor is a measurement nobody made.
 *
 * ## Why the optimum labels are visible text
 *
 * The brief asks for the optimum of each curve to be "marked with a dot and a
 * label". A `<title>` on the dot is a tooltip: invisible in a screenshot, invisible
 * to a keyboard reader, invisible to a screen reader. So the label is a `<text>`
 * element beside the dot, and the label is the only thing on the chart that says
 * which end of the sweep the model preferred.
 *
 * ## Why coincident markers are drawn as nested rings with staggered labels
 *
 * On every committed snapshot both curves peak at the same width, so the two dots
 * land within a unit of each other. Two filled dots would show as one and the reader
 * would conclude the second optimum was not marked at all — the opposite of what the
 * data says. So each marker is a ring whose radius grows with its position among the
 * coincident ones, and its label is pushed up by the same step: two marks, both
 * visible, and the overlap stated rather than hidden.
 */
import { PLOT, linePath } from "./chart-geometry.js";
import type { ChartMarker, ChartSeries } from "./chart-series.js";
import type { Scale } from "../../../../core/format/chart-scale.js";

export type PlotScales = {
  readonly x: Scale;
  readonly y: Scale;
};

/** The radius of the innermost marker, and the step added for each coincident one. */
const MARKER_RADIUS = 4;
const MARKER_RING_STEP = 3;

/** How far a label sits above its dot, and how much further for each ring. */
const LABEL_LIFT = 12;
const LABEL_STAGGER = 14;

/** One path per series, each with its own colour and dash pattern. */
export function SeriesPaths({
  series,
  scales,
}: {
  readonly series: readonly ChartSeries[];
  readonly scales: PlotScales;
}) {
  return (
    <>
      {series.map((one) => (
        <path
          key={one.id}
          className="chart__line"
          d={linePath(
            one.points.map((point) => ({ x: scales.x.at(point.x), y: scales.y.at(point.y) })),
          )}
          stroke={one.colour}
          strokeDasharray={one.dash}
          fill="none"
          data-series={one.id}
        />
      ))}
    </>
  );
}

/** A ringed dot and a visible label at each optimum. */
export function MarkerDots({
  markers,
  series,
  scales,
}: {
  readonly markers: readonly ChartMarker[];
  readonly series: readonly ChartSeries[];
  readonly scales: PlotScales;
}) {
  return (
    <>
      {markers.map((marker) => {
        const y = markerY(series, marker);
        if (y === null) return null;

        return (
          <Marker
            key={`${marker.seriesId}-${marker.label}`}
            marker={marker}
            cx={scales.x.at(marker.x)}
            cy={scales.y.at(y)}
            ring={ringIndex(markers, marker)}
          />
        );
      })}
    </>
  );
}

/**
 * One marker: its dot, and its label.
 *
 * The label flips to the inside of the plot near the right edge, because the widest
 * width a sweep can measure sits at the right edge and a label anchored `start`
 * there would run out of the viewBox and be clipped.
 *
 * It also flips **below** the dot when there is no room above. On the committed
 * snapshots the optimum is the last point, which is the highest one, so the dot sits
 * on the plot's top edge and an above-the-dot label would be clamped back down to
 * the same baseline as the other one — two labels on top of each other, which is the
 * collision the ring stagger exists to prevent. Clamping is the wrong repair: it
 * keeps the label inside the frame and throws away the stagger. Flipping keeps both.
 */
function Marker({
  marker,
  cx,
  cy,
  ring,
}: {
  readonly marker: ChartMarker;
  readonly cx: number;
  readonly cy: number;
  readonly ring: number;
}) {
  const nearRight = cx > (PLOT.left + PLOT.right) / 2;
  const offset = LABEL_LIFT + ring * LABEL_STAGGER;
  const labelY = labelBaseline(cy, offset);

  return (
    <g className="chart__marker-group" data-marker={marker.label}>
      <circle
        className="chart__marker"
        cx={cx}
        cy={cy}
        r={MARKER_RADIUS + ring * MARKER_RING_STEP}
        fill={ring === 0 ? marker.colour : "none"}
        stroke={marker.colour}
        strokeWidth={2}
      />
      <text
        className="chart__marker-label"
        x={cx + (nearRight ? -8 : 8)}
        y={labelY}
        textAnchor={nearRight ? "end" : "start"}
        fill={marker.colour}
      >
        {marker.label}
      </text>
    </g>
  );
}

/**
 * Where a label's baseline goes: above the dot when there is room, below it when
 * there is not.
 *
 * The `ring` offset is added on whichever side is chosen, so two coincident markers
 * stay separated in both cases. The result is clamped to the plot on the far side
 * only, because a label that runs off the bottom is as unreadable as one clipped at
 * the top.
 */
function labelBaseline(cy: number, offset: number): number {
  const above = cy - offset;
  if (above >= PLOT.top + LABEL_LIFT) return above;

  return Math.min(PLOT.bottom - 4, cy + offset);
}

/** The plot border, drawn last so it is never hidden under a line. */
export function PlotFrame() {
  return (
    <rect
      className="chart__frame"
      x={PLOT.left}
      y={PLOT.top}
      width={PLOT.right - PLOT.left}
      height={PLOT.bottom - PLOT.top}
    />
  );
}

/** The y value of a marker, or `null` when its series or width is not drawn. */
function markerY(series: readonly ChartSeries[], marker: ChartMarker): number | null {
  const owner = series.find((candidate) => candidate.id === marker.seriesId);
  const match = owner?.points.find((point) => point.x === marker.x);

  return match?.y ?? null;
}

/**
 * How many markers at the same width come before this one.
 *
 * The first marker at a width is drawn filled and the next ones as progressively
 * larger rings, so coincident optima read as "both are here" instead of as one dot.
 * The order is the series order, which is stable, so the drawing does not change
 * between renders.
 */
function ringIndex(markers: readonly ChartMarker[], marker: ChartMarker): number {
  return markers.slice(0, markers.indexOf(marker)).filter((other) => other.x === marker.x).length;
}
