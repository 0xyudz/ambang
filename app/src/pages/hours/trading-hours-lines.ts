/**
 * The trading-hours panel's lines, as data.
 *
 * ## Why the panel is built from an outcome and not a profile
 *
 * The profile can fail to exist for four different reasons, and each is a
 * different statement about the evidence. Taking the outcome keeps the reason
 * attached; taking a `TradingHoursProfile | null` would collapse all four into one
 * blank, and a blank panel reads as "nothing to report" rather than "could not be
 * measured".
 *
 * ## Why the chart is optional in the result
 *
 * The lines are always produced. The chart is produced only when there is a
 * profile, because a bar chart of an empty profile would draw 24 zero-height bars
 * and look like a measurement of nothing rather than an absence of one.
 */
import { tradingHoursLines } from "../../../../core/format/trading-hours-copy.js";
import type {
  HourProfileOutcome,
  TradingHoursProfile,
} from "../../../../core/types/trading-hours.js";

export type HoursLine = {
  readonly key: string;
  readonly text: string;
  readonly kind: "finding" | "missing";
};

export type TradingHoursPanel = {
  readonly lines: readonly HoursLine[];
  /** Present only when a profile was measured. */
  readonly profile: TradingHoursProfile | null;
};

export function tradingHoursPanel(outcome: HourProfileOutcome): TradingHoursPanel {
  const kind = outcome.kind === "unavailable" ? "missing" : "finding";

  return {
    lines: tradingHoursLines(outcome).map((text, index) => ({
      key: `trading-hours-${String(index)}`,
      text,
      kind,
    })),
    profile: outcome.kind === "profile" ? outcome.profile : null,
  };
}
