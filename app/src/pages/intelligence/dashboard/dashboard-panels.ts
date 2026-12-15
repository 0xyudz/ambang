/**
 * The figures the dashboard's bands are built from, derived once.
 *
 * ## Why the panels are derived here and not inside the components
 *
 * The design's second band is a ring divided among venues and a list of findings. Each of those is
 * a *reading* of one of the four recorded panels, and the rule the dashboard has kept since it was
 * six sections is that a figure on a card and the figure in the evidence table are the same object
 * formatted twice. So the ring's slices are the exit panel's own rows and the findings are the
 * panels' own first lines, and nothing here re-computes a share from a raw scan.
 *
 * ## Why a ring that cannot be drawn is `null` and not an empty ring
 *
 * `Donut` draws nothing when no slice has a fraction, which would leave the card's heading over
 * blank space. The caller needs to know *that* there is nothing so it can print the panel's own
 * sentence instead, so the absence is a value rather than a silently empty drawing.
 */
import { exitVerdict } from "../../../../../core/format/exit-copy.js";
import { formatNumber, formatUsdCompact } from "../../../../../core/format/usd.js";
import { formatPctPoints } from "../../../../../core/format/pct.js";
import { panelSentence, shortAddress } from "./dashboard-text.js";
import type { DonutSlice } from "../../../components/charts/Donut.js";
import type { IconName } from "../../../components/Icon.js";
import type { ExitPanel, ExitRow } from "../../exit/exit-lines.js";
import type { ExitDependency } from "../../../../../core/types/exit-dependency.js";
import type { ExitDependencyState } from "../../exit/useExitDependency.js";
import type { RecordedReadings } from "../useRecordedReadings.js";

/** One line of the "Key insights" panel: a panel's conclusion, and the door to its evidence. */
export type InsightRow = {
  readonly key: string;
  readonly title: string;
  readonly icon: IconName;
  /** The panel's own first sentence, whitespace normalised for a proportional font. */
  readonly sentence: string;
  /** `true` when that sentence is a finding rather than the reason there is none. */
  readonly measured: boolean;
  readonly detailId: "exit" | "basis" | "hours";
};

/**
 * The three recorded panels that conclude something, in the order they argue.
 *
 * Coverage is not here: it counts files, which is a fact about this deployment rather than a
 * finding about the pool, and the card beside this list says so in its own words.
 */
const INSIGHT_PANELS: readonly {
  readonly key: string;
  readonly title: string;
  readonly icon: IconName;
  readonly detailId: "exit" | "basis" | "hours";
}[] = [
  { key: "exit", title: "Stable exit", icon: "shield", detailId: "exit" },
  { key: "basis", title: "Wrapper basis", icon: "scale", detailId: "basis" },
  { key: "hours", title: "Trading hours", icon: "clock", detailId: "hours" },
];

export function keyInsights(readings: RecordedReadings): readonly InsightRow[] {
  return INSIGHT_PANELS.map((panel) => {
    const first = linesFor(panel.detailId, readings)[0];

    return {
      key: panel.key,
      title: panel.title,
      icon: panel.icon,
      sentence: panelSentence(first?.text ?? "Nothing was recorded for this panel."),
      measured: first !== undefined && first.kind === "finding",
      detailId: panel.detailId,
    };
  });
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

/** One labelled figure printed beside the ring. */
export type RingFact = { readonly label: string; readonly value: string };

/** The concentration ring, or `null` when no route carries a share to divide. */
export type ConcentrationReading = {
  readonly slices: readonly DonutSlice[];
  readonly centreValue: string;
  readonly centreLabel: string;
  readonly facts: readonly RingFact[];
  /** The scan's own sentence when it could not state an index, or `null`. */
  readonly verdict: string | null;
};

/** How many venues the ring names before the rest are summed into one slice. */
const TOP_ROUTES = 3;

export function concentrationReading(
  state: ExitDependencyState,
  panel: ExitPanel,
): ConcentrationReading | null {
  if (state.status !== "ready") return null;

  const routes = panel.rows.filter((row) => row.sharePct !== null && row.sharePct > 0);
  if (routes.length === 0) return null;

  return {
    slices: ringSlices(routes),
    centreValue: formatUsdCompact(state.reading.observedReserveUsd),
    centreLabel: "observed exit reserve",
    facts: ringFacts(state.reading, routes.length),
    verdict: state.reading.unavailable === null ? null : exitVerdict(state.reading),
  };
}

/**
 * The ring's slices: the largest venues named, the remainder summed.
 *
 * The remainder is a real sum and not an "other" bucket of convenience — every stable route the
 * scan observed is either named or counted into it, so the ring is a closed set and its arcs add to
 * the whole. A remainder of effectively nothing is dropped rather than drawn as a zero-width arc
 * with a `0.0%` legend row.
 */
function ringSlices(routes: readonly ExitRow[]): readonly DonutSlice[] {
  const top = routes.slice(0, TOP_ROUTES);
  const slices = top.map((row) => sliceOf(row));
  const rest = routes.length - top.length;
  if (rest === 0) return slices;

  const fraction = 1 - top.reduce((sum, row) => sum + (row.sharePct ?? 0) / 100, 0);
  if (!(fraction > 0.0005)) return slices;

  return [
    ...slices,
    {
      key: "rest",
      label: `Other stable routes (${String(rest)})`,
      value: formatPctPoints(fraction * 100, 1),
      share: formatPctPoints(fraction * 100, 1),
      fraction,
    },
  ];
}

function sliceOf(row: ExitRow): DonutSlice {
  return {
    key: row.key,
    label: `${row.dex} \u00b7 ${shortAddress(row.key)}`,
    value: row.reserve,
    share: row.share,
    fraction: (row.sharePct ?? 0) / 100,
  };
}

/**
 * The index figures, printed beside the ring rather than inside it.
 *
 * The ring's centre holds the reserve the shares are taken of, because that is what the arcs add up
 * to. The index and the effective-venue count are *properties* of the same distribution, so they
 * sit beside it where they can be read as sentences rather than squeezed into the hole.
 *
 * A figure the scan could not state is omitted rather than printed as a dash: the ring beside it
 * already shows the shares, and a dash in a two-item list reads as a broken number. The card's
 * `verdict` line carries the scan's own explanation when that happens.
 */
function ringFacts(reading: ExitDependency, routeCount: number): readonly RingFact[] {
  const facts: RingFact[] = [];

  if (reading.concentrationHhi !== null && Number.isFinite(reading.concentrationHhi)) {
    facts.push({ label: "Herfindahl index", value: formatNumber(reading.concentrationHhi, 3) });
  }
  if (reading.effectiveVenues !== null && Number.isFinite(reading.effectiveVenues)) {
    facts.push({ label: "Effective venues", value: formatNumber(reading.effectiveVenues, 2) });
  }

  return [
    ...facts,
    {
      label: "Stable routes",
      value: `${String(routeCount)} of ${String(reading.routesObserved)} observed`,
    },
  ];
}

/** How many route rows the table prints before the evidence view takes over. */
export const ROUTE_ROWS = 5;
