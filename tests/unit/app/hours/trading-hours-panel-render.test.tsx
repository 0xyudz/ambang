import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TradingHoursPanelView } from "../../../../app/src/pages/hours/TradingHoursPanel.js";
import { tradingHoursPanel } from "../../../../app/src/pages/hours/trading-hours-lines.js";
import type {
  HourBucket,
  HourProfileOutcome,
  TradingHoursProfile,
} from "../../../../core/types/trading-hours.js";

/**
 * The trading-hours panel, as rendered.
 *
 * ## What the render has to get right
 *
 *   - The heading is a question about the pool's trading, never a verdict on the
 *     range. That is the one-question contract.
 *   - The chart is absent when there is no profile, and its accessible name
 *     states the finding rather than "bar chart".
 *   - The lines are `.hours__line`, not `.assumption`, so the card's seven
 *     assumption paragraphs stay countable.
 */

function bucket(hour: number, meanVolumeUsd: number, share: number): HourBucket {
  return { hour, volumeUsd: meanVolumeUsd, candles: 1, meanVolumeUsd, share };
}

function profile(): TradingHoursProfile {
  const peak = bucket(14, 8_309_855, 0.2);
  const quiet = bucket(10, 2_246_000, 0.05);
  return {
    buckets: [quiet, peak],
    totalVolumeUsd: 100_000_000,
    candleCount: 1000,
    topHours: [peak, bucket(15, 7_768_840, 0.06), bucket(13, 5_553_202, 0.02), bucket(16, 5_118_436, 0.01)],
    topShare: 0.2979,
    hoursToHalf: 9,
    peak,
    quiet,
    ratio: 3.6996,
  };
}

function render(outcome: HourProfileOutcome): string {
  return renderToStaticMarkup(<TradingHoursPanelView panel={tradingHoursPanel(outcome)} />);
}

describe("the trading-hours panel", () => {
  it("asks about the pool's trading, not the range", () => {
    // The one-question contract: this panel qualifies the fee estimate. A heading
    // like "Is this range right?" would be a second verdict.
    const html = render({ kind: "profile", profile: profile() });

    expect(html).toContain("When does this pool trade?");
    expect(html).not.toContain("Is this range right?");
  });

  it("renders a bar per hour when a profile was measured", () => {
    const html = render({ kind: "profile", profile: profile() });

    expect(html.match(/class="chart__bar/g) ?? []).toHaveLength(24);
  });

  it("marks the busiest hours as peaks", () => {
    const html = render({ kind: "profile", profile: profile() });

    expect(html.match(/chart__bar--peak/g) ?? []).toHaveLength(4);
  });

  it("gives the chart an accessible name that states the finding", () => {
    // A chart summarised as "bar chart" is a picture a screen-reader user cannot
    // use. The name repeats the number the sentence above it prints.
    const html = render({ kind: "profile", profile: profile() });

    expect(html).toContain("29.8% of volume lands in");
    expect(html).toContain("14:00, 15:00, 13:00, 16:00 UTC");
  });

  it("renders the four finding lines", () => {
    const html = render({ kind: "profile", profile: profile() });

    expect(html.match(/class="hours__line"/g) ?? []).toHaveLength(4);
  });

  it("uses its own line class, not the card's assumption class", () => {
    // `result-card-render.test.tsx` counts `.assumption` paragraphs to prove seven
    // figures produce seven claims. A panel line under that class would make the
    // count uninterpretable.
    const html = render({ kind: "profile", profile: profile() });

    expect(html).not.toContain('class="assumption"');
  });

  it("withholds the chart when the profile could not be built", () => {
    const html = render({ kind: "unavailable", reason: "no-hourly-series" });

    expect(html).not.toContain("<svg");
    expect(html).not.toContain("chart__bar");
  });

  it("marks the unavailable line as missing", () => {
    const html = render({ kind: "unavailable", reason: "no-hourly-series" });

    expect(html).toContain("hours__line--missing");
    expect(html).toContain("Not measured:");
  });

  it("always states the disclosure, measured or not", () => {
    // The refutation has to be visible in the state where the number is absent
    // too, or a reader who only sees the empty state never learns the panel does
    // not claim asset classes.
    for (const outcome of [
      { kind: "profile", profile: profile() },
      { kind: "unavailable", reason: "no-volume" },
    ] as const) {
      expect(render(outcome)).toContain("not of what it holds");
    }
  });

  it("labels the x axis as a clock, not a volume axis", () => {
    const html = render({ kind: "profile", profile: profile() });

    expect(html).toContain("UTC hour");
    expect(html).toContain(">00<");
    expect(html).toContain(">23<");
  });
});
