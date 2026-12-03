/**
 * The list of figures, rendered from descriptors.
 *
 * The renderer has no way to skip an assumption line: it renders what the
 * descriptor carries, and `Figure` requires one. That is the whole reason the
 * figures are data — the rule lives in the type, so it cannot be forgotten at the
 * ninth figure.
 */
import { Figure } from "./Figure.js";
import { FigureValueView } from "./FigureValueView.js";
import type { ResultFigure } from "./result-figures.js";

export function FigureList({ figures }: { readonly figures: readonly ResultFigure[] }) {
  return (
    <div className="figures">
      {figures.map((figure) => (
        <Figure
          key={figure.key}
          label={figure.label}
          value={<FigureValueView value={figure.value} />}
          assumption={figure.assumption}
        />
      ))}
    </div>
  );
}
