/**
 * One figure and the assumption line that belongs to it, as a single unit.
 *
 * ## Why this is a component and not two lines of JSX
 *
 * The brief's rule is that every number carries its assumption, visible, not in a
 * tooltip. Written as two sibling elements, that rule holds only as long as every
 * author remembers the second one — and the failure is silent, because a card with
 * a missing assumption line looks exactly like a card whose figure needs none.
 *
 * Here `assumption` is a required `string`. A caller cannot render a figure
 * without one, and `AssumptionLine` refuses an empty string, so the only way to
 * add a number to this card is to say what it assumes.
 *
 * ## Why the value is a `ReactNode`
 *
 * The fee is not one number: it is a figure plus its TVL band, because a single
 * fee value would claim a precision the data does not have. Passing the rendered
 * `BandDisplay` in keeps that decision where it belongs, in the component that
 * knows about bands, while the pairing with the assumption line stays here.
 */
import type { ReactNode } from "react";

import { AssumptionLine } from "./AssumptionLine.js";

export function Figure({
  label,
  value,
  assumption,
}: {
  readonly label: string;
  readonly value: ReactNode;
  /** Required: a figure without its assumption is the thing this product forbids. */
  readonly assumption: string;
}) {
  return (
    <div className="figure">
      <div className="figure__row">
        <span className="figure__label">{label}</span>
        <span className="figure__value num">{value}</span>
      </div>
      <AssumptionLine text={assumption} />
    </div>
  );
}
