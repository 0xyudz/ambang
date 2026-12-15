/**
 * The six dashboard sections, assembled from one set of readings.
 *
 * ## Why the sections are a table and not six calls in the view
 *
 * The order is an argument, and it is the argument the page makes: what the venue is, what was
 * found, then the evidence for each finding, then what is missing, then what cannot be computed
 * here. Keeping the order in one table means the view cannot reorder it by editing JSX, a section
 * cannot be forgotten by omitting a component, and the dashboard's own section index is generated
 * from the same list — so an index item cannot point at a section the page does not draw.
 *
 * ## Why every section is built from `RecordedReadings`
 *
 * That object is the single read of the committed files — the same panels the Advanced view
 * renders. So the dashboard is not a second analysis: it is a second *presentation* of one, and
 * there is no code path in which a card could compute a figure the evidence table does not show.
 *
 * ## Why the Simulation Evidence section is built from the capability
 *
 * It is the one section with no recorded input, because it has no input at all: those four panels
 * compare two things a run produced, and this screen runs nothing. Its content is therefore a
 * statement about authorization, taken from the same `runAccess` the Advanced view's run group
 * uses.
 */
import { dataCoverageCards } from "./dashboard-coverage.js";
import { keyFindingCards } from "./dashboard-findings.js";
import { poolOverviewCards } from "./dashboard-pool.js";
import { simulationEvidenceCards, simulationEvidenceLede, simulationEvidenceNotice } from "./dashboard-run.js";
import { tradingBehaviourCards } from "./dashboard-trading.js";
import { venueStructureCards } from "./dashboard-venue.js";
import type { DashboardCard, DashboardSection, SectionNotice } from "./dashboard-types.js";
import type { RecordedReadings } from "../useRecordedReadings.js";
import type { Capability } from "../../../state/capability.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

export type DashboardInput = {
  readonly readings: RecordedReadings;
  readonly snapshot: Snapshot;
  readonly capability: Capability;
  readonly date: string;
};

/** One section's identity and the cards it holds, as a function of the page's inputs. */
type SectionSpec = {
  readonly id: string;
  readonly title: string;
  readonly lede: (input: DashboardInput) => string;
  readonly cards: (input: DashboardInput) => readonly DashboardCard[];
  readonly notice?: (input: DashboardInput) => SectionNotice | null;
};

const SECTIONS: readonly SectionSpec[] = [
  {
    id: "overview",
    title: "Pool overview",
    lede: () =>
      "The venue itself, before any measurement of it: the reserve it holds, the fee tier in " +
      "force, the mechanism it resolved to, and which exchange it runs on.",
    cards: (input) =>
      poolOverviewCards({
        snapshot: input.snapshot,
        capability: input.capability,
        date: input.date,
      }),
  },
  {
    id: "findings",
    title: "Key research findings",
    lede: () =>
      "What the four recorded panels concluded, in the order they argue. Each finding is the " +
      "panel's own sentence; the sections below carry the evidence for it.",
    cards: (input) => keyFindingCards(input.readings),
  },
  {
    id: "venue-structure",
    title: "Venue Structure",
    lede: () =>
      "Two things the price series cannot show, because the series is computed from this " +
      "pool's own trades: whether leaving depends on one venue, and whether the unit quoted is " +
      "the asset or one wrapper of it.",
    cards: (input) => venueStructureCards(input.readings),
  },
  {
    id: "trading-behaviour",
    title: "Trading Behaviour",
    lede: () =>
      "When this pool's volume actually happens. The fee model treats a day as evenly traded; " +
      "this is the measurement that makes that assumption checkable on this pool.",
    cards: (input) =>
      tradingBehaviourCards({
        outcome: input.readings.hoursOutcome,
        hours: input.readings.hours,
      }),
  },
  {
    id: "data-coverage",
    title: "Data Coverage",
    lede: () =>
      "Which committed files exist for this pool. A recording that exists is not a claim that " +
      "it is complete, and a missing one means nobody took it — not that the thing measured " +
      "was zero.",
    cards: (input) => dataCoverageCards(input.readings.coverage),
  },
  {
    id: "simulation-evidence",
    title: "Simulation Evidence",
    lede: (input) => simulationEvidenceLede(input.capability),
    cards: (input) => simulationEvidenceCards(input.capability),
    notice: (input) => simulationEvidenceNotice(input.capability),
  },
];

export function dashboardSections(input: DashboardInput): readonly DashboardSection[] {
  return SECTIONS.map((spec) => ({
    id: spec.id,
    title: spec.title,
    lede: spec.lede(input),
    cards: spec.cards(input),
    notice: spec.notice === undefined ? null : spec.notice(input),
  }));
}
