/**
 * The four panels that read committed files and run no simulation.
 *
 * ## Why these explanations are data and not page copy
 *
 * The same four panels appear on a pool's own page, on a result card and here. If the
 * caveat lived in the component, each surface would grow its own version of it and the
 * weakest one would be the one a reader found. Keeping the sentences in a table keyed by
 * panel id means there is one statement per panel, and a test can assert that all five
 * parts are present for every id.
 *
 * ## Why each `doesNotProve` names the inference a reader would actually make
 *
 * A generic "correlation is not causation" line is true and useless. Each sentence below
 * refuses the specific reading the number invites — that a bounded scan measures the whole
 * market, that a missing file means the thing does not exist, that a concentrated hour is
 * a stock-market pattern — because those are the readings a reader arrives with.
 */
import type { PanelGuide, RecordedPanelId } from "./panel-guide.js";

export const RECORDED_GUIDE: Readonly<Record<RecordedPanelId, PanelGuide>> = {
  exit: {
    id: "exit",
    name: "Exit dependency",
    question: "How much of this token's stable exit runs through this one pool?",
    measures:
      "The share of the token's stablecoin-paired reserve that sits in this pool, summed " +
      "from the reserve figures the API publishes for each pool.",
    means:
      "Leaving the position depends on one venue staying open. A high share is a single " +
      "point of failure in the position's own venue, not a judgement about the token.",
    doesNotProve:
      "That the exit is impossible, and not how a large withdrawal would move the price. " +
      "Reserve is not depth, and this product computes no price-impact estimate.",
    data:
      "data/exit/index.json names the token for this pool; the recorded scan for that token " +
      "is re-added in the browser by the same function the tests exercise.",
    limits:
      "The scan stops at its page limit, so the share is an upper bound and the total it " +
      "divides by is a lower bound. Only stablecoin pairs are counted, and a pool the scan " +
      "never reached is not measured rather than measured at zero.",
  },
  basis: {
    id: "basis",
    name: "Wrapper basis",
    question: "Is this pool quoting the asset, or one wrapper of it?",
    measures:
      "The price spread between the wrapper this pool holds and the cheapest other wrapper " +
      "of the same asset that traded enough to be priced.",
    means:
      "The unit this pool quotes is not the only unit of the asset, and the units are priced " +
      "differently. A range drawn around one wrapper is not a range around the asset.",
    doesNotProve:
      "Which price is correct. The data describes the aggregated tokenized market, not the " +
      "underlying asset's spot market, so no premium to a true price can be computed.",
    data:
      "data/basis/index.json names the asset for this pool; the recorded scan for that asset " +
      "is recomputed in the browser from the committed wrapper catalogue.",
    limits:
      "The catalogue is page-bounded and a wrapper is only counted above the recorded " +
      "liquidity floor, so the published spread is a lower bound on the true dispersion.",
  },
  hours: {
    id: "hours",
    name: "Trading hours",
    question: "When does this pool's volume actually happen?",
    measures:
      "Volume per candle for each UTC hour, and the share of the day's volume that lands in " +
      "the busiest four hours.",
    means:
      "The fee estimate spreads a day's volume evenly across the day. This is the " +
      "measurement that makes that assumption checkable on this pool.",
    doesNotProve:
      "That a concentrated hour is a stock-market pattern, and nothing about future volume. " +
      "The most concentrated pool measured is a stablecoin pair, not an equity pool.",
    data: "The snapshot's own hourly candle series (snapshot.series.hour).",
    limits:
      "Needs at least 100 hourly candles and 12 populated hours. Snapshots recorded before " +
      "the hourly series existed carry none, and the panel says so rather than drawing an " +
      "empty chart.",
  },
  coverage: {
    id: "coverage",
    name: "Data coverage",
    question: "What has actually been recorded about this pool?",
    measures:
      "Which files exist for this pool: committed snapshots and their depth, whether an " +
      "hourly series was recorded, and whether the exit and wrapper-basis scans were taken.",
    means:
      "What Ambang could and could not look at. It is the list behind every other panel on " +
      "this screen, and the reason a panel above may be missing.",
    doesNotProve:
      "That a missing recording means the thing does not exist. It means nobody recorded it, " +
      "which is a fact about this deployment rather than about the pool.",
    data:
      "data/index.json, the snapshot files it names, and the two recording catalogues " +
      "(data/exit/index.json and data/basis/index.json).",
    limits:
      "Coverage is counted, not sampled: a file that is present is not a claim that its " +
      "contents are complete, and a catalogue that could not be read is reported as unknown " +
      "rather than as absent.",
  },
};
