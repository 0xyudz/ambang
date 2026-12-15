/**
 * What each Volume by Price card is called, and why it has no figure.
 *
 * ## Why the labels are a table
 *
 * Four cards have to keep the same names and the same order in two states — measured and
 * absent — or a reader comparing a page with a tape against one without would be comparing two
 * different layouts. A table is the one place that order exists, and the absent branch maps over
 * it rather than repeating the four names.
 *
 * ## Why every absent reason names the state it came from
 *
 * "No data" merges three different findings: no recording exists for the day, the recording
 * would not parse, and the read has not finished. The first is ordinary, the second is a defect
 * in a committed file, and the third is not a finding at all — so each gets its own sentence,
 * and the absent cards print the sentence rather than a dash.
 */
import { Icon } from "../../../components/Icon.js";
import type { Kpi } from "../../../components/Kpi.js";
import type { TapeState } from "./useTape.js";

/** The scope every card shares: one recorded day, not a window and not a market. */
export const SCOPE = "One recorded day of trades for this pool, aggregated by price.";

export const CARD_LABELS: readonly { readonly label: string; readonly icon: Kpi["icon"] }[] = [
  { label: "Volume recorded", icon: <Icon name="coins" /> },
  { label: "Busiest price", icon: <Icon name="chart" /> },
  { label: "Tape coverage of the day", icon: <Icon name="shield" /> },
  { label: "Volume inside this band", icon: <Icon name="grid" /> },
];

/** The four cards with no figure, each carrying the one reason the tape is not readable. */
export function absentKpis(state: Exclude<TapeState, { status: "ready" }>): readonly Kpi[] {
  const reason = absentReason(state);

  return CARD_LABELS.map((entry) => ({
    icon: entry.icon,
    label: entry.label,
    value: null,
    absent: reason,
    note: SCOPE,
  }));
}

export function absentReason(state: Exclude<TapeState, { status: "ready" }>): string {
  if (state.status === "loading") return "Reading the recorded trades for this pool and day…";
  if (state.status === "absent") {
    return (
      `No trade recording exists for ${state.day}. Tapes are recorded one day per pool, so ` +
      "there is nothing here to measure — this is an absence of a recording, not a day that " +
      "traded nothing. Run `npm run tape -- <pool>` to record one."
    );
  }

  return (
    `Not measured: the recorded tape could not be read (${state.message}). This is a problem ` +
    "loading the file, not a property of the pool."
  );
}
