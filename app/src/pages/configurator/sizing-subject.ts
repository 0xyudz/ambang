/**
 * What the sizing screen is about, whether or not a snapshot exists for it.
 *
 * ## Why the form no longer takes a `Snapshot`
 *
 * The sizing form was written when the only pool it could size was one with a committed file. Its
 * builders read `snapshot.series.day`, `snapshot.pool.reserveInUsd` and `snapshot.canonicalHash`
 * directly, which made "a pool the catalogue holds" a precondition of the screen rather than a
 * property of one source. CoinGecko serves the same facts live — candles, a reserve, a price — and
 * the product's rule is that the catalogue is a temporary copy, not a second kind of data. So the
 * form reads a *subject*: the values every sizing surface actually needs, plus the words that
 * describe the resolution of the series.
 *
 * ## Why the words travel with the subject
 *
 * A live response carries hourly candles. Calling fifteen hourly closes "15 days" is the same
 * factor-of-24 error `core/format/window-span.ts` was written to stop, one screen further up. The
 * unit, the plural, the adjective and the heading are therefore derived once, here, from the
 * measured interval of the series — and a caller that needs to say "days" has to take the word from
 * the subject that knows. `COMMITTED_WORDS` is the default for the committed path, where every
 * series is daily.
 *
 * ## Why the reserve is parsed here and not at the call site
 *
 * `reserveInUsd` arrives as a decimal string with more precision than a double holds, and
 * `liquidityUsd` is an `Observed` whose absent branch carries a reason. Both are turned into
 * `number | null` once: `null` means "no usable figure", and every consumer then prints its own
 * sentence rather than a zero. `SizingColumns` and `shareReading` used to disagree about this
 * because each parsed the string itself.
 */
import { candleUnit, intervalAdjective } from "../../../../core/format/window-span.js";
import { detectInterval } from "../../../../core/engine/detect-interval.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { DataOrigin, MarketPoolRecord, Observed } from "../../../../core/types/market-data.js";
import type { PoolType } from "../../../../core/types/pool-meta.js";
import type { SeriesInterval } from "../../../../core/types/series-interval.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** Which source the numbers on the sizing screen were read from. */
export type SizingSource = "committed" | "live";

/**
 * The words a series of this resolution has to be described with.
 *
 * Not a formatting helper: a sentence that says "days" about hourly candles is a false claim about
 * how long a position was exposed, so the vocabulary is data the subject carries rather than
 * something each component is trusted to build.
 */
export type SeriesWords = {
  /** `day`, `hour` or `candle`. */
  readonly unit: string;
  readonly units: string;
  /** `daily`, `hourly` or `candle`. */
  readonly adjective: string;
  /** The suffix a lookback preset prints: `d`, `h`, or nothing when the interval is unmeasured. */
  readonly short: string;
  /** `snapshot` or `live series`: what the numbers were read out of. */
  readonly series: string;
  readonly source: SizingSource;
  /** The clause qualifying the newest close, which differs by source. */
  readonly spotNote: string;
  /** The heading over the observations, which names what the candles belong to. */
  readonly sayHeading: string;
  /** The paragraph under that heading: what was measured, and what it is not. */
  readonly sayHint: string;
};

/**
 * Where the subject came from, in the shape the review section prints.
 *
 * The two branches are not interchangeable: a committed snapshot is identified by a date and a
 * hash a judge can recompute, a live reading by the origin CoinGecko answered with and the instant
 * it was read. A live reading has no hash, and printing an empty one would read as a hash of
 * nothing.
 */
export type SizingOrigin =
  | {
      readonly kind: "committed";
      /** `YYYY-MM-DD`, resolved by the loader. */
      readonly date: string;
      readonly canonicalHash: string;
      readonly fetchedAt: string;
      readonly requests: number;
    }
  | {
      readonly kind: "live";
      readonly dataOrigin: DataOrigin;
      readonly retrievedAt: string | null;
      readonly requests: number;
    };

export type SizingSubject = {
  readonly pool: string;
  readonly name: string | null;
  readonly dex: string | null;
  /** `null` on a live reading: the API publishes no mechanism classification. */
  readonly type: PoolType | null;
  /** The pool's reserve, or `null` when the source's figure is not a usable number. */
  readonly tvlUsd: number | null;
  /**
   * The provider's 24-hour traded volume, or `null` when it published none.
   *
   * Carried because the reserve cannot be judged without it: a $0.0006 reserve beside $28 M of
   * volume is not a thin pool, it is a broken reading, and the two numbers have to meet somewhere
   * for a screen to say so.
   */
  readonly volumeUsd24h: number | null;
  /** When the provider says the pool was created, or `null` when it did not say. */
  readonly poolCreatedAt: string | null;
  readonly candles: readonly Candle[];
  readonly interval: SeriesInterval | null;
  readonly origin: SizingOrigin;
  readonly words: SeriesWords;
};

/** The one-letter suffix a lookback preset prints. Nothing when the resolution is unmeasured. */
const SHORT_SUFFIX: Readonly<Record<string, string>> = {
  day: "d",
  hour: "h",
  candle: "",
};

/** The default the committed path has always used: a daily file read out of a snapshot. */
export const COMMITTED_WORDS: SeriesWords = wordsFor("day", "committed");

/** The unit, the plural, the adjective and the source, derived from one measured interval. */
export function wordsFor(interval: SeriesInterval | null, source: SizingSource): SeriesWords {
  const unit = candleUnit(interval);
  const committed = source === "committed";

  return {
    unit,
    units: `${unit}s`,
    adjective: intervalAdjective(interval),
    short: SHORT_SUFFIX[interval ?? "candle"] ?? "",
    series: committed ? "snapshot" : "live series",
    source,
    spotNote: committed
      ? "The final close inside the window, not a live quote."
      : "The final close of the newest candle the live response carried.",
    sayHeading: committed ? "What the committed candles say" : "What the live candles say",
    sayHint: committed
      ? "Measured from the snapshot this run would read — not from a live feed. The window " +
        "moves as you change the lookback, and the share inside the bounds as you change the width."
      : "Measured from the CoinGecko series this screen read — not a committed snapshot. The " +
        "window moves as you change the lookback, and the share inside the bounds as you change " +
        "the width.",
  };
}

/** A committed snapshot as a sizing subject, with the day its directory is named after. */
export function subjectOfSnapshot(snapshot: Snapshot, date: string): SizingSubject {
  return {
    pool: snapshot.pool.address,
    name: snapshot.pool.name,
    dex: snapshot.pool.dex,
    type: snapshot.pool.type,
    tvlUsd: usableUsd(snapshot.pool.reserveInUsd),
    volumeUsd24h: null,
    poolCreatedAt: snapshot.pool.poolCreatedAt,
    candles: snapshot.series.day,
    interval: "day",
    origin: {
      kind: "committed",
      date,
      canonicalHash: snapshot.canonicalHash,
      fetchedAt: snapshot.fetchedAt,
      requests: snapshot.provenance.length,
    },
    words: COMMITTED_WORDS,
  };
}

/**
 * A live CoinGecko record as a sizing subject.
 *
 * `interval` is measured from the candles rather than assumed: a response that carried only three
 * rows has no measurable gap, and `detectInterval` answers `null` for it. The words then fall back
 * to `candle`, which is true whatever the resolution is.
 */
export function subjectOfLive(record: MarketPoolRecord): SizingSubject {
  const candles = record.ohlcv.present ? record.ohlcv.value : [];
  const interval = detectInterval(candles);

  return {
    pool: record.poolAddress,
    name: textOf(record.name),
    dex: textOf(record.dex),
    type: null,
    tvlUsd: record.liquidityUsd.present ? usableUsd(record.liquidityUsd.value) : null,
    volumeUsd24h: record.volumeUsd24h.present ? usableUsd(record.volumeUsd24h.value) : null,
    poolCreatedAt: textOf(record.poolCreatedAt),
    candles,
    interval,
    origin: {
      kind: "live",
      dataOrigin: record.origin,
      retrievedAt: record.provenance[0]?.retrievedAt ?? null,
      requests: record.provenance.length,
    },
    words: wordsFor(interval, "live"),
  };
}

/** The pool's name, or a phrase that claims nothing when the source published none. */
export function subjectLabel(subject: SizingSubject): string {
  return subject.name ?? "This pool";
}

/**
 * `null` when the source's string is not a usable number.
 *
 * A reserve the API sent as `"abc"` and one it never sent are the same absence to this screen, and
 * both must reach the reader as a sentence rather than as a zero. `Number("")` is `0`, which is
 * why the empty string is checked before the parse.
 */
function usableUsd(raw: string): number | null {
  if (raw.trim() === "") return null;

  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function textOf(observed: Observed<string>): string | null {
  return observed.present ? observed.value : null;
}
