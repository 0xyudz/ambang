/**
 * Renders the gate verdicts as the table a human reads.
 *
 * Kept separate from `gates.mjs` for one reason: the script's job is to make
 * requests and record what came back, and a script that also owns column widths
 * is a script whose failure modes include "the evidence printed wrong". This
 * module takes strings in and returns strings out, so the table can be checked
 * without a network.
 *
 * Column widths are computed from the content rather than hard-coded. The
 * evidence column is the one that grows, and a fixed width would either truncate
 * a finding or leave the table ragged as soon as the sample changed.
 */

const HEADERS = ["Gate", "Verdict", "Evidence"];
const SEPARATOR = "  ";

function padCell(cell, width) {
  return cell.padEnd(width, " ");
}

/**
 * Builds the table as text. The last column is not padded, so no line carries
 * trailing whitespace into a diff or a terminal selection.
 */
export function renderTable(verdicts) {
  const rows = verdicts.map((verdict) => [
    verdict.id,
    verdict.pass ? "PASS" : "FAIL",
    verdict.evidence,
  ]);
  const widths = HEADERS.map((header, column) =>
    Math.max(header.length, ...rows.map((row) => row[column].length)),
  );

  const renderRow = (cells) =>
    cells
      .map((cell, column) => (column === cells.length - 1 ? cell : padCell(cell, widths[column])))
      .join(SEPARATOR)
      .trimEnd();

  return [renderRow(HEADERS), ...rows.map(renderRow)].join("\n");
}

/**
 * The closing line.
 *
 * It names the call count because the monthly quota is finite and a diagnostic
 * that does not say what it cost is a diagnostic people run casually. It also
 * states plainly that a FAIL is a valid outcome — the Phase 0 run produced two,
 * and both narrowed the product honestly rather than being "fixed".
 */
export function renderSummary(summary, calls) {
  const verdict = summary.allPassed
    ? "All five gates passed."
    : `${summary.passed} passed, ${summary.failed} failed. A failing gate is a finding, not an error to hide.`;

  return `${verdict} ${calls} API call(s) spent.`;
}
