/**
 * Turns raw `trades/range` rows into the one price series a tape needs.
 *
 * ## What went wrong before
 *
 * The recorder read `price_from_in_usd` from every row. On a two-token pool half
 * the rows trade *toward* the base token, so that field held the quote token's
 * price. Measured on the committed Orca tape:
 *
 * ```
 * 50.54% of recorded volume sat below the day's candle low
 *  0.00% of it could fall inside any band drawn around the base token's price
 * ```
 *
 * The fee audit was therefore comparing a histogram of two different assets
 * against one range. `price-orientation.ts` decides the side from the token
 * addresses and returns the base token's price for both orientations.
 *
 * ## Why the exclusions are counted rather than filtered
 *
 * A tape that silently dropped a third of its rows would look complete. Every
 * exclusion is a named count on the file, so a reader can see what was discarded
 * and why, and `describeExclusions` turns those counts into the sentence a
 * refusal prints.
 *
 * ## Why an empty tape throws
 *
 * A recording with no priced trade is not an empty tape: it is a recording that
 * cannot answer the question it exists for. Writing it would put a file of zeros
 * on disk that the audit would then report as a measured `$0.00`, which is the
 * one thing this product must never do.
 */
import { classifyTrade } from "./tape-classify.js";
import { bucketise } from "./tape-buckets.js";
import { tallySides } from "./price-orientation.js";
import type { PricedTrade, TapeBuckets } from "./tape-buckets.js";
import type { RawTradeRow, TapeExclusions } from "./tape-classify.js";
import type { OrientationTally } from "./price-orientation.js";

export type TapeBuildInput = {
  readonly trades: readonly RawTradeRow[];
  readonly baseMint: string | null;
  readonly quoteMint: string | null;
  /** `YYYY-MM-DD`, the UTC day this tape covers. */
  readonly date: string;
  /** The day's opening price. Buckets are sized from it, never from the trades. */
  readonly anchor: number;
};

export type TapeBuild = {
  readonly buckets: TapeBuckets;
  /** How many priced trades came from each side. Proves both were exercised. */
  readonly orientation: OrientationTally;
  readonly exclusions: TapeExclusions;
  /** Trades that contributed to the buckets. */
  readonly used: number;
  /** Newest and oldest timestamp among the **priced** trades. */
  readonly firstTs: string | null;
  readonly lastTs: string | null;
};

/**
 * Filters, orients and buckets the rows.
 *
 * `firstTs`/`lastTs` describe the priced trades only, so the span on the file
 * cannot claim coverage of a period whose rows were all excluded.
 */
export function buildTape(input: TapeBuildInput): TapeBuild {
  const trades: PricedTrade[] = [];
  const sides: ("base" | "quote")[] = [];
  const exclusions = { anomalous: 0, unresolved: 0, offDay: 0, unusable: 0 };

  for (const row of input.trades) {
    const outcome = classifyTrade(row, {
      baseMint: input.baseMint,
      quoteMint: input.quoteMint,
      date: input.date,
    });

    if (outcome.kind === "priced") {
      trades.push(outcome.trade);
      sides.push(outcome.side);
    } else {
      exclusions[outcome.reason] += 1;
    }
  }

  if (trades.length === 0) {
    throw new RangeError(
      `buildTape: none of ${input.trades.length} trades for ${input.date} could be priced. ` +
        `${describeExclusions(exclusions)}. Check that the pool's base and quote mints are ` +
        "recorded in data/tokens.json, and that the day actually traded.",
    );
  }

  return {
    buckets: bucketise(trades, input.anchor),
    orientation: tallySides(sides),
    exclusions,
    used: trades.length,
    ...spanOf(trades),
  };
}

/** The newest and oldest priced timestamps. Rows arrive newest-first, but this does not assume it. */
function spanOf(trades: readonly PricedTrade[]): { firstTs: string; lastTs: string } {
  let firstTs = trades[0]!.timestamp;
  let lastTs = trades[0]!.timestamp;

  for (const { timestamp } of trades) {
    if (timestamp > firstTs) firstTs = timestamp;
    if (timestamp < lastTs) lastTs = timestamp;
  }

  return { firstTs, lastTs };
}

/** Every exclusion count in one sentence, so a refusal names what it discarded. */
export function describeExclusions(exclusions: TapeExclusions): string {
  return (
    `anomalous ${exclusions.anomalous}, off-day ${exclusions.offDay}, ` +
    `unresolved ${exclusions.unresolved}, unusable ${exclusions.unusable}`
  );
}
