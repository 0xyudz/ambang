/**
 * Market Concentration's four headline figures, from the exit scan.
 *
 * ## Why these four, and what they are *not*
 *
 * The mockup leads with four cards about a *market*: an index, a number of effective
 * competitors, a leading venue's share, and a venue count. Ambang has exactly one scan that
 * can speak to any of that — the token's stable-exit scan — and it measures **exit routes**,
 * not a market. So every card here is labelled as an exit figure and the panel's lede says
 * so in the first sentence.
 *
 * That distinction is the whole reason this screen can exist honestly. `concentrationHhi` is
 * the Herfindahl index over the reserve shares of the pools that pair this token against a
 * stablecoin. It is not the token's market share, not a DEX ranking, and not a
 * network-wide concentration. A card headed "Market concentration" with this number under it
 * would be a claim the scan never made.
 *
 * ## Why the share card says "at most"
 *
 * The scan is page-bounded, so the denominator is a lower bound on the true total and the
 * share is an upper bound on the true share. `exit-copy.ts` states that everywhere it prints
 * the figure; this module does not get to print it more precisely.
 *
 * ## Why an absent figure is a sentence and not a dash
 *
 * A scan that was never taken and a scan that found no stable route are different findings,
 * and `0` would merge them into a third that is false for both. Each card carries the
 * classifier's own sentence where one exists, so the reader is told which of the two they
 * are looking at.
 */
import { formatNumber } from "../../../../../core/format/usd.js";
import { formatPctPoints } from "../../../../../core/format/pct.js";
import { exitVerdict } from "../../../../../core/format/exit-copy.js";
import { Icon } from "../../../components/Icon.js";
import type { Kpi } from "../../../components/Kpi.js";
import type { ExitDependency } from "../../../../../core/types/exit-dependency.js";
import type { ExitDependencyState } from "../../exit/useExitDependency.js";

/** The scope sentence every card on this screen shares, so none of them can imply a market. */
const SCOPE =
  "Measured across the pools that pair this token against a stablecoin, not across a market.";

export function concentrationKpis(state: ExitDependencyState): readonly Kpi[] {
  if (state.status !== "ready") return absentKpis(absentReason(state));

  return measuredKpis(state.reading);
}

/** The four measured cards, in the order the argument makes: index, spread, own share, scope. */
function measuredKpis(reading: ExitDependency): readonly Kpi[] {
  return [hhiCard(reading), venuesCard(reading), shareCard(reading), routesCard(reading)];
}

/**
 * The Herfindahl index over the stable-exit reserve shares.
 *
 * `0` is a real value here and it is not the same as `null`: an index of zero would mean the
 * exit is spread infinitely thin, which cannot happen with a finite route count, so a zero
 * reaching this card is a defect in the scan rather than a finding. It is printed as the
 * scan recorded it rather than being corrected here — the card's note says what it is, and
 * inventing a floor would be a second opinion about a number this module did not compute.
 */
function hhiCard(reading: ExitDependency): Kpi {
  const hhi = reading.concentrationHhi;

  if (hhi === null || !Number.isFinite(hhi)) {
    return {
      icon: <Icon name="pie" />,
      label: "Exit concentration",
      value: null,
      absent: noIndexReason(reading),
      note: SCOPE,
    };
  }

  return {
    icon: <Icon name="pie" />,
    label: "Exit concentration",
    value: formatNumber(hhi, 3),
    note: `Herfindahl index over the stable-exit reserve shares, from 0 to 1. ${SCOPE}`,
  };
}

/** `1 / HHI`: how many equally-sized venues the exit behaves like. */
function venuesCard(reading: ExitDependency): Kpi {
  const venues = reading.effectiveVenues;

  if (venues === null || !Number.isFinite(venues)) {
    return {
      icon: <Icon name="grid" />,
      label: "Effective venues",
      value: null,
      absent: noIndexReason(reading),
      note: `One divided by the index beside it. ${SCOPE}`,
    };
  }

  return {
    icon: <Icon name="grid" />,
    label: "Effective venues",
    value: formatNumber(venues, 2),
    note:
      "One divided by the index beside it: the exit behaves like this many equally-sized " +
      `venues. ${SCOPE}`,
  };
}

/** This pool's share of the stable exit. An upper bound, for the reason in the type's header. */
function shareCard(reading: ExitDependency): Kpi {
  if (reading.sharePct === null) {
    return {
      icon: <Icon name="building" />,
      label: "This pool's share",
      value: null,
      absent: exitVerdict(reading),
      note: SCOPE,
    };
  }

  return {
    icon: <Icon name="building" />,
    label: "This pool's share",
    value: `At most ${formatPctPoints(reading.sharePct, 1)}`,
    note:
      "The scan is page-bounded, so the denominator is a floor and this share is a ceiling. " +
      SCOPE,
  };
}

/**
 * How much of the scan was usable.
 *
 * Always measurable: the counts are facts about the file that was read, and they are the
 * scope for the three cards beside them. A reader comparing an index of `0.42` against an
 * index of `0.19` needs to know whether the two were computed from four routes or forty.
 */
function routesCard(reading: ExitDependency): Kpi {
  const counted = reading.stableRoutes.length;

  return {
    icon: <Icon name="layers" />,
    label: "Stable routes counted",
    value: `${String(counted)} of ${String(reading.routesObserved)}`,
    note:
      "Routes classified as stable exits, out of every pool the scan observed. " +
      `${String(reading.excludedRoutes.length)} were excluded as volatile or same-token.`,
  };
}

/**
 * Why no index could be formed.
 *
 * `exitVerdict` is reused rather than reworded: it already holds one sentence per
 * `ExitUnavailable` reason, and a second table here would be a second explanation of the same
 * absence that could drift from the one the panel above prints.
 */
function noIndexReason(reading: ExitDependency): string {
  if (reading.unavailable !== null) return exitVerdict(reading);

  return "The scan observed no stable route with a positive reserve, so no index could be formed.";
}

/** The reason every card carries when the scan itself is not readable. */
function absentReason(state: Exclude<ExitDependencyState, { status: "ready" }>): string {
  if (state.status === "loading") return "Reading the recorded exit routes for this token…";
  if (state.status === "not-recorded") {
    return (
      "No exit scan was recorded for this token, so no concentration was measured. " +
      "Run `npm run exit -- <pool>` to record one."
    );
  }

  return (
    `Not measured: the recorded exit routes could not be read (${state.message}). ` +
    "This is a problem loading the file, not a property of the pool."
  );
}

/** All four cards absent, each with the same reason, so no card renders a zero in place of one. */
function absentKpis(reason: string): readonly Kpi[] {
  const labels: readonly { readonly label: string; readonly icon: Kpi["icon"] }[] = [
    { label: "Exit concentration", icon: <Icon name="pie" /> },
    { label: "Effective venues", icon: <Icon name="grid" /> },
    { label: "This pool's share", icon: <Icon name="building" /> },
    { label: "Stable routes counted", icon: <Icon name="layers" /> },
  ];

  return labels.map((entry) => ({
    icon: entry.icon,
    label: entry.label,
    value: null,
    absent: reason,
    note: SCOPE,
  }));
}
