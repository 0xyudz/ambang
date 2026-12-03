/**
 * One assumption line: a padded label and the claim that follows it.
 *
 * ## Why the label is padded in the string rather than laid out in CSS
 *
 * The lines are read as a block — `Fee`, `IL`, `Net` one above the other — and the
 * column is what makes them scannable. Doing it in CSS would need a grid per
 * figure, and the figures are not siblings: each line sits under its own number in
 * a different part of the card. Padding the text keeps the alignment inside the
 * string, where it travels with the line and survives being copied out of the page
 * or asserted in a test.
 *
 * That only works if the line renders in a monospace font with whitespace
 * preserved, which is the caller's job — `.assumption` in `result.css` does both.
 *
 * ## Why the column is a constant here and not typed into each module
 *
 * `Threshold` is the longest label the product uses (nine characters), and a
 * second module padding to eight would put one line half a character out of step
 * with the rest. One definition means adding a longer label is one edit.
 */

/** The label column, in characters. `Threshold` is nine, so this leaves one space. */
export const LABEL_COLUMN = 10;

/**
 * `labelledLine("Fee", "fee tier 0.25% …")` -> `"Fee       fee tier 0.25% …"`.
 *
 * The body always starts at the same offset. A label at or past the column is
 * separated by one space instead of being truncated: a label that does not fit is
 * a naming problem to see, not to hide. `padEnd` alone does not do that — a string
 * already at the width gets no padding, and the body would run into the label.
 */
export function labelledLine(label: string, body: string): string {
  if (label.trim() === "") {
    throw new RangeError("labelledLine: a line with no label cannot be scanned for.");
  }
  if (body.trim() === "") {
    throw new RangeError(
      `labelledLine: the "${label}" line has no claim. A label alone would look like a figure with no assumption.`,
    );
  }

  if (label.length >= LABEL_COLUMN) return `${label} ${body}`;
  return `${label.padEnd(LABEL_COLUMN, " ")}${body}`;
}
