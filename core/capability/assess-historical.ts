/**
 * Historical Analysis: is there a time series, and is it usable for the window asked about?
 *
 * ## Why this is not part of Research
 *
 * Research can be complete with a single current reading: a price, a liquidity figure and a
 * trade count describe the pool right now. Historical Analysis needs a *series*, and a series
 * has properties a single reading does not — depth, regularity, and holes. A pool with a
 * perfect current reading and no candles is fully researchable and cannot be analysed
 * historically. Those are different answers and this module exists so they can differ.
 *
 * ## Why a gap does not refuse the whole capability
 *
 * A missing hour is a fact about the data, and refusing the entire dataset for one hole is
 * the arbitrariness Q-2 names. A series with a 70-hour hole is still the best evidence of
 * what happened before and after that hole, and it supports most questions: a daily
 * close-to-close return over the window, a fee-yield average, a drawdown. What it does not
 * support is anything that assumes the hole was a continuous stretch of quiet — a time-in-range
 * percentage over the gap, a volatility estimate, an "hours at this price" count.
 *
 * So a hole is reported as a **limitation** and the capability stays available. The caller
 * that needs the assumption checks the limitation; the caller that does not is not blocked.
 * The alternative — refusing the dataset — would make the product unable to say anything
 * about a pool whose history has one bad day, which is most real pools.
 *
 * ## Why `series: "absent"` is insufficient rather than unavailable
 *
 * A snapshot with no `series.hour` is a file that was recorded before hourly capture existed,
 * or a pool younger than one bucket. There is nothing to analyse and nothing to retry: the
 * data does not exist. That is `insufficient-data`, and it is a fact about the recording
 * rather than about the provider.
 */
import { granted, verdict } from "./verdict-of.js";
import type { AssessmentInput, CapabilityVerdict } from "../types/capability.js";

export function assessHistoricalAnalysis(input: AssessmentInput): CapabilityVerdict {
  if (input.snapshot !== "present") {
    return verdict(
      "historical-analysis",
      "insufficient-data",
      "No committed snapshot was read for this pool, so there is no recorded series to " +
        "analyse over time.",
    );
  }

  if (input.series === "absent") {
    return verdict(
      "historical-analysis",
      "insufficient-data",
      "The committed snapshot holds no candle series, so there is no history to analyse. The " +
        "file exists; the series in it does not.",
    );
  }

  return granted(
    "historical-analysis",
    "A committed snapshot with a candle series was read, so this pool's history can be " +
      "analysed over the recorded window.",
    input.limitations,
  );
}
