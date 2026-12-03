/**
 * Rendering a figure value: three cases, and the band is the interesting one.
 *
 * The band case exists because a fee figure is never a single number. Everything
 * else is text or a dash with a reason, and both of those are one line.
 */
import { BandDisplay } from "./BandDisplay.js";
import { MissingFigure } from "./MissingFigure.js";
import type { FigureValue } from "./result-figures.js";

export function FigureValueView({ value }: { readonly value: FigureValue }) {
  if (value.kind === "band") return <BandDisplay band={value.band} />;
  if (value.kind === "missing") return <MissingFigure value={value.value} />;
  return <>{value.text}</>;
}
