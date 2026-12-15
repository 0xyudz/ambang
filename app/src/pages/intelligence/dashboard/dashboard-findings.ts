/**
 * The Key Research Findings section: the four recorded panels' conclusions, in one place.
 *
 * ## Why this section repeats findings that appear again below
 *
 * It does not repeat them — it *is* them, at the top. The sections below are organised by subject
 * (venue, trading behaviour, coverage), which is the right way to read the evidence and the wrong
 * way to answer "what did this page find". A reader who has ten seconds needs the four conclusions
 * together, in the order the panels make them, before the argument for each.
 *
 * ## Why the findings are the panels' own sentences and not a summary written here
 *
 * A summary is a second interpretation of the evidence, and it is the one that would drift: the
 * panel's sentence is edited, the summary is not, and the page then says two different things about
 * one measurement. So each finding is the panel's first finding line — the sentence the builder
 * wrote beside the number — and this section adds only the ordering and the label.
 *
 * ## Why an absent measurement still appears
 *
 * A finding list that silently dropped the panels that could not be measured would read as four
 * conclusions where there are two. Each card carries the panel's own absence sentence instead, so
 * the list is always the same length and always says which of the four were measured.
 *
 * ## Why the coverage card is built differently from the other three
 *
 * The other three panels each carry a `finding` line, so their card can read `kind` and report
 * "Measured" or "Not measured". The coverage panel states a **count of files**, which is a real
 * fact but not a finding about the pool — see `coverageCard` for the false "Measured" claim this
 * replaced.
 */
import { panelSentence } from "./dashboard-text.js";
import type { DashboardCard } from "./dashboard-types.js";
import type { RecordedReadings } from "../useRecordedReadings.js";

/** The three recorded panels whose first line is a finding, in the order the argument makes. */
const FINDING_PANELS: readonly {
  readonly key: string;
  readonly title: string;
  readonly detailId: "exit" | "basis" | "hours";
}[] = [
  { key: "finding-exit", title: "Stable exit", detailId: "exit" },
  { key: "finding-basis", title: "Wrapper basis", detailId: "basis" },
  { key: "finding-hours", title: "Trading hours", detailId: "hours" },
];

export function keyFindingCards(readings: RecordedReadings): readonly DashboardCard[] {
  return [...FINDING_PANELS.map((panel) => findingCard(panel, readings)), coverageCard(readings)];
}

/**
 * One panel's conclusion, as a card.
 *
 * `available` follows the panel's own first line: a `finding` line is a measurement, an
 * `unavailable` line is the reason there is none. That is the distinction the panel already makes,
 * so the card reads it rather than deciding again from the raw state.
 */
function findingCard(
  panel: (typeof FINDING_PANELS)[number],
  readings: RecordedReadings,
): DashboardCard {
  const first = linesFor(panel.detailId, readings)[0];
  const measured = first !== undefined && first.kind === "finding";

  return {
    key: panel.key,
    title: panel.title,
    value: measured ? "Measured" : "Not measured",
    valueKind: "status",
    valueNote: measured ? "from committed files" : null,
    interpretation: panelSentence(first?.text ?? "Nothing was recorded for this panel."),
    availability: measured
      ? "The evidence behind this finding is on this page: open the panel to read the rows it was computed from."
      : "This is an absence of a recording, not a measurement of zero. The panel below names the command that would record it.",
    available: measured,
    bars: [],
    detailId: panel.detailId,
  };
}

/**
 * The coverage panel's conclusion, which is a **count of files** and not a finding.
 *
 * ## The defect this replaces
 *
 * This card used to be built like the other three: the panel's `finding` sentence was wrapped in a
 * synthetic `{ kind: "finding" }` line so `findingCard` would accept it, and the card then printed
 * **Measured** — `available: true`, "from committed files", with the green figure treatment.
 *
 * That is a false success claim in the one place the page must be careful. `recordedCount` counts
 * how many of four files exist; it is not a measurement of the pool, and a pool with one recording
 * out of four would have read "Measured" as loudly as one with all four. The synthetic `kind` also
 * meant the card's availability depended on a label this module invented rather than on anything
 * the panel said.
 *
 * So the count is printed as a count: `3 of 4` with `recordings exist` beneath it, which is exactly
 * the sentence the panel writes. The card is `available` because the count is real — it is not an
 * absence — and its caveat says what the count does and does not mean.
 */
function coverageCard(readings: RecordedReadings): DashboardCard {
  const { coverage } = readings;

  return {
    key: "finding-coverage",
    title: "Data coverage",
    value: `${String(coverage.recordedCount)} of ${String(coverage.totalCount)}`,
    valueKind: "figure",
    valueNote: "recordings exist",
    interpretation: coverage.finding,
    availability:
      "A recording that exists is not a claim that it is complete, and a missing one means " +
      "nobody took it — not that the thing measured was zero. The panel below names each file.",
    available: true,
    bars: [],
    detailId: "coverage",
  };
}

/** The panel's lines, chosen by id so this module never reads a state it does not own. */
function linesFor(
  id: "exit" | "basis" | "hours",
  readings: RecordedReadings,
): readonly { readonly text: string; readonly kind: "finding" | "unavailable" | "missing" }[] {
  if (id === "exit") return readings.exit.lines;
  if (id === "basis") return readings.basis.lines;
  return readings.hours.lines;
}
