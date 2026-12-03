/**
 * The shape of a chart series, shared by the line chart and its legend.
 *
 * A separate module because both files need the type and neither owns it. Putting
 * it in `LineChart.tsx` would make the legend import the chart it is supposed to
 * describe, and a `.tsx` exporting a type plus a component breaks React Fast
 * Refresh.
 */

export type ChartPoint = { readonly x: number; readonly y: number };

export type ChartSeries = {
  /** Stable identity, used for React keys and for the legend's order. */
  readonly id: string;
  readonly label: string;
  readonly points: readonly ChartPoint[];
  /** A CSS custom-property reference, so the palette stays in `tokens.css`. */
  readonly colour: string;
  /** SVG dash pattern. The second series is dashed even when colour is ignored. */
  readonly dash: string;
};

/** A dot at a named x, used for the two optima. */
export type ChartMarker = {
  readonly x: number;
  /** Which series the dot sits on. Named, not inferred from the colour. */
  readonly seriesId: string;
  readonly label: string;
  readonly colour: string;
};

/** A vertical line at the user's current width, with its label above the plot. */
export type ChartGuide = { readonly x: number; readonly label: string };
