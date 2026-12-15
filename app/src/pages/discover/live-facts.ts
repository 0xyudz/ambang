/**
 * The rows the live pool page prints, as values rather than as markup.
 *
 * ## Why the live page has its own builders
 *
 * The committed page's builders read a `DiscoverRow` and a `Snapshot`. A live reading has
 * neither: it is a `MarketPoolRecord`, and the three cards it fills answer the same three
 * questions with different words — "Market metrics" rather than "Recorded metrics", and a
 * response's extent rather than a file's. What is shared is the *shape*: `Fact`, the same
 * absence rule, and the same `FactCard` beneath.
 *
 * ## Why every reading goes through `readingOf`
 *
 * A `Figure` is either a formatted string or a `MissingValue` carrying its reason. `Fact` and
 * `Kpi` both express absence as `value: null` plus `absent: string`. Funnelling the two shapes
 * through one function means a row can never lose its reason in translation, which is the one
 * defect the whole absence contract exists to prevent.
 *
 * ## Why a note never travels with an absence
 *
 * A note qualifies a reading ("traded volume, not liquidity"). Under a sentence that says the
 * reading does not exist it would be a second explanation for one gap, so `factOf` drops it —
 * the same rule `FigureItem` applies to its caption.
 */
import { activityFigure, liveFeeFigure, priceFigure, usdFigure } from "./live-figures.js";
import { createdFigure, pairFigure, venueFigure } from "./live-detail-figures.js";
import type { Fact } from "./pool-facts.js";
import type { Figure } from "./figures.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** A reading and, when there is none, the sentence that says why. */
export type Reading = {
  readonly value: string | null;
  readonly absent?: string;
  readonly note?: string;
};

/** One `Observed` list reduced to a row count, or to the reason there is no count. */
type ObservedList =
  | { readonly present: true; readonly value: readonly unknown[] }
  | { readonly present: false; readonly reason: string };

/** A figure resolved to the `Fact` / `Kpi` absence contract. */
export function readingOf(figure: Figure): Reading {
  return typeof figure === "string" ? { value: figure } : { value: null, absent: figure.reason };
}

/** One fact row: the reading or its reason, and a note only when a reading exists. */
function factOf(label: string, figure: Figure, note?: string): Fact {
  const reading = readingOf(figure);
  if (reading.value === null) return { label, ...reading };
  return note === undefined ? { label, value: reading.value } : { label, value: reading.value, note };
}

/** An hour bucket's start, UTC, to the minute: `2026-12-14 03:00`. */
export function hourStamp(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " ");
}

/** What the record says the pool is. */
export function liveIdentityFacts(record: MarketPoolRecord): readonly Fact[] {
  return [
    factOf("Token pair", pairFigure(record.name)),
    factOf("Venue", venueFigure(record.dex)),
    {
      label: "Mechanism",
      value: null,
      absent: "A live market reading carries no mechanism classification, so nothing was identified.",
    },
    factOf("Created", createdFigure(record.poolCreatedAt)),
    { label: "Network", value: record.network },
  ];
}

/** The readings the live response carries, each with the scope it covers. */
export function liveMetricFacts(record: MarketPoolRecord): readonly Fact[] {
  return [
    factOf("Price", priceFigure(record.priceUsd), "the base token's price, as the API reported it"),
    factOf(
      "24h volume",
      usdFigure(record.volumeUsd24h, "volume"),
      "traded volume over 24 hours, not liquidity",
    ),
    factOf("24h trades", activityFigure(record)),
    factOf(
      "Reserve",
      usdFigure(record.liquidityUsd, "liquidity"),
      "one figure for the whole pool, not a depth-at-a-price series",
    ),
    factOf("Fee tier", liveFeeFigure(record.poolFeePercentage)),
  ];
}

/** What the live response itself contains: its candles and its trades. */
export function liveRecordedFacts(record: MarketPoolRecord): readonly Fact[] {
  const candles = record.ohlcv.present ? record.ohlcv.value : null;

  return [
    {
      label: "Hourly candles",
      ...countFact(record.ohlcv, "the live response's own OHLCV"),
    },
    candleEdge(candles, "Oldest candle", "first"),
    candleEdge(candles, "Newest candle", "last"),
    { label: "Trades", ...countFact(record.trades) },
    {
      label: "Committed days",
      value: null,
      absent: "A live reading has no committed snapshot, so there are no recorded days to list.",
    },
  ];
}

/** Every reading the live page asks for and the response did not supply. */
export function liveAbsentFacts(record: MarketPoolRecord): readonly Fact[] {
  return [
    ...liveIdentityFacts(record),
    ...liveMetricFacts(record),
    ...liveRecordedFacts(record),
  ].filter((fact) => fact.value === null);
}

function countFact(observed: ObservedList, note?: string): Reading {
  if (!observed.present) return { value: null, absent: observed.reason };

  const rows = `${String(observed.value.length)} rows`;
  return note === undefined ? { value: rows } : { value: rows, note };
}

/** One end of the candle series, or the reason the response holds no candle at all. */
function candleEdge(
  candles: readonly Candle[] | null,
  label: string,
  which: "first" | "last",
): Fact {
  const candle = which === "first" ? candles?.[0] : candles?.at(-1);
  if (candle === undefined) {
    return { label, value: null, absent: "The live response holds no hourly candle." };
  }

  return { label, value: hourStamp(candle[0]), note: "the hour bucket's start, UTC" };
}
