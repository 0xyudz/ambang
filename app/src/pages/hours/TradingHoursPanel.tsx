/**
 * The trading-hours panel: when this pool's volume actually happens.
 *
 * ## Why this panel exists on a page about a range
 *
 * The card's fee figure comes from `volume * feeTier * share * fractionInRange`,
 * and `fractionInRange` spreads a day's price span across the day as if time were
 * uniform. That assumption has a second one underneath it — that the day's
 * *volume* is uniform too — and neither is stated anywhere the reader can see. This
 * panel prints the measurement that makes the second one checkable.
 *
 * It is therefore a qualification of the fee figure, like the resolution panel
 * qualifies the window and the fee audit qualifies the estimate. It does not judge
 * the range, which is what keeps the one-question contract intact.
 *
 * ## Why the disclosure says concentration is not a stock signal
 *
 * The lane exists because tokenized equities concentrate volume around the US
 * session, and a reader will reach for that explanation. The measurement refuses
 * it: the most concentrated pool measured on 2026-12-04 is PancakeSwap USDT/USDC at
 * 77.4%, more than any equity pool. So the disclosure states the refutation before
 * the reader forms the wrong inference from the number.
 *
 * ## Why the lines use their own class
 *
 * `.hours__line` rather than `.assumption`, for the same reason the other panels
 * do: `result-card-render.test.tsx` counts `.assumption` paragraphs to prove seven
 * figures produce seven claims, and panel lines under that class would make the
 * count uninterpretable.
 */
import { HOURS_DISCLOSURE } from "../../../../core/format/trading-hours-copy.js";
import { HoursChart } from "./HoursChart.js";
import type { TradingHoursPanel as Panel } from "./trading-hours-lines.js";

export function TradingHoursPanelView({ panel }: { readonly panel: Panel }) {
  return (
    <section className="hours" aria-labelledby="hours-heading">
      <h2 className="hours__heading" id="hours-heading">
        When does this pool trade?
      </h2>
      <p className="hours__disclosure">{HOURS_DISCLOSURE}</p>

      {panel.profile === null ? null : (
        <HoursChart profile={panel.profile} summary={chartSummary(panel)} />
      )}

      <div className="hours__group" aria-label="Trading hours">
        {panel.lines.map((line) => (
          <p
            key={line.key}
            className={line.kind === "missing" ? "hours__line hours__line--missing" : "hours__line"}
          >
            {line.text}
          </p>
        ))}
      </div>
    </section>
  );
}

/**
 * The chart's accessible name, built from the same profile the bars use.
 *
 * A chart summarised as "bar chart" would be a picture a screen-reader user cannot
 * use. This states the finding, which is what the caption also shows.
 */
function chartSummary(panel: Panel): string {
  const profile = panel.profile;
  if (profile === null) return "Trading hours";

  const share = Math.round(profile.topShare * 1000) / 10;
  const hours = profile.topHours.map((bucket) => `${String(bucket.hour).padStart(2, "0")}:00`);

  return (
    `Volume per candle for each UTC hour. ${String(share)}% of volume lands in ` +
    `${hours.join(", ")} UTC.`
  );
}
