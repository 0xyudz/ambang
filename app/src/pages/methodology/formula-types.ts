/**
 * What a published formula is.
 *
 * ## Why the type is its own module
 *
 * Six formulas across three files and the page that renders them all need this
 * shape. Declaring it inside one of the formula modules would make the other two
 * import from a sibling they have no other reason to know about, which is how a
 * dependency between two leaves appears.
 */

export type FormulaId =
  | "constantProductIl"
  | "concentratedIl"
  | "fractionInRange"
  | "feeRevenue"
  | "costModel"
  | "score";

export type Formula = {
  readonly id: FormulaId;
  readonly label: string;
  /** ASCII arithmetic, in a mono font. Line breaks are meaningful. */
  readonly expression: string;
  /** What the formula means, and what it does not model. */
  readonly note: string;
};
