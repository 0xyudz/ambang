/**
 * The rows the pool's own page prints, as values rather than as markup.
 *
 * ## Why the three cards are built here and not in their components
 *
 * Each of the design's three panels under the chart — "Pool Identity", "Key Metrics", "Pool
 * Activity" — is a short list of `label → reading` rows. What makes them worth a module is the
 * absence rule: every reading is either a formatted measurement or a sentence saying why it is
 * not there, and a component that decided that inline would be a fourth place where "the
 * snapshot did not record this" is worded. Here the rule is stated once and each card is a
 * `map` over it.
 *
 * ## Why a reading is `string | null` with a separate `absent`
 *
 * `null` alone would render as a dash, and a dash with no explanation is the exact defect the
 * product forbids. The pair makes the reason travel with the absence, so a card cannot drop it.
 *
 * ## Why the change is measured on the recorded candles and not called "24h"
 *
 * The design's card says "24h Change". This snapshot's newest candle is a *day* bucket, and the
 * file was captured on a different date from the candle it ends on — so "24h" would be a claim
 * about the live market that nothing in the file supports. What the file does support is the
 * move between the last two recorded closes, which is exact arithmetic on two rows that exist.
 * The row is therefore labelled with the candle it ends on, and its note names the pair.
 */
import { FEE_SOURCE_SHORT } from "../../../../core/format/fee-source.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdCompact, formatUsdPrice } from "../../../../core/format/usd.js";
import { prefillFeeTier } from "../../state/fee-prefill.js";
import { dexLabel, mechanismWord } from "./card-links.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { PoolHistory } from "./usePoolHistory.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** One row of a facts card: a name, a reading, and what qualifies it. */
export type Fact = {
  readonly label: string;
  /** The reading, or `null` when it was not measured. */
  readonly value: string | null;
  /** Why there is no reading. Required whenever `value` is `null`. */
  readonly absent?: string;
  /** What the reading covers, or where it came from. */
  readonly note?: string;
};

/** A candle's own date, in UTC, which is the bucket's start. */
export function candleDate(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10);
}

/** A timestamp as a date, or `null` when the string is not a time at all. */
function isoDate(value: string | null): string | null {
  if (value === null) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : null;
}

/**
 * The pool's identity: what it is, where it lives, and when it was created.
 *
 * The address is deliberately absent from this list. It is not a reading but the subject, it is
 * long enough to wrap a column, and it needs a copy control — so the card renders it as its own
 * element above these rows.
 */
export function identityFacts(row: DiscoverRow): readonly Fact[] {
  const { entry, snapshot } = row;

  return [
    { label: "Venue", value: dexLabel(entry.dex) },
    {
      label: "Mechanism",
      value: mechanismWord(snapshot?.pool.type ?? null),
      note: snapshot === null ? "No snapshot was readable, so nothing was identified." : undefined,
    },
    {
      label: "Created",
      value: isoDate(snapshot?.pool.poolCreatedAt ?? null),
      absent: "The API did not publish a creation date for this pool.",
    },
    { label: "Network", value: snapshot?.network ?? null, absent: "No snapshot was readable." },
  ];
}

/**
 * The readings the design puts beside the price.
 *
 * Every one of them is a single field of the recorded file, or a difference between two rows of
 * it. Nothing here is a live figure and nothing here is modelled: a reader comparing this card
 * against the snapshot can find each number.
 */
export function metricFacts(row: DiscoverRow): readonly Fact[] {
  const { snapshot } = row;
  const last = snapshot?.series.day.at(-1);

  return [
    {
      label: "Last close",
      value: last === undefined ? null : formatUsdPrice(last[4]),
      absent: "The snapshot holds no daily candle, so there is no close to report.",
      note: last === undefined ? undefined : `the close of ${candleDate(last[0])}`,
    },
    changeFact(snapshot),
    {
      label: "Volume, last candle",
      value: last === undefined ? null : formatUsdCompact(last[5]),
      absent: "The snapshot holds no daily candle, so there is no traded volume to report.",
      note: "traded volume, not liquidity",
    },
    reserveFact(snapshot),
    feeFact(snapshot),
  ];
}

/** The move between the last two recorded closes. */
function changeFact(snapshot: Snapshot | null): Fact {
  const rows = snapshot?.series.day ?? [];
  const last = rows.at(-1);
  const prior = rows.at(-2);
  if (last === undefined || prior === undefined || prior[4] === 0) {
    return {
      label: "Change, last candle",
      value: null,
      absent: "Two closes are needed for a change, and this snapshot records fewer than two.",
    };
  }

  const pct = (last[4] / prior[4] - 1) * 100;
  const sign = pct > 0 ? "+" : "";

  return {
    label: "Change, last candle",
    value: `${sign}${formatPctPoints(pct, 2)}`,
    note: `${candleDate(prior[0])} to ${candleDate(last[0])}, from the recorded closes`,
  };
}

/** The pool's reserve, which is the one liquidity figure the file carries. */
function reserveFact(snapshot: Snapshot | null): Fact {
  const raw = snapshot?.pool.reserveInUsd ?? null;
  const value = raw === null ? Number.NaN : Number(raw);

  if (!Number.isFinite(value)) {
    return {
      label: "Reserve",
      value: null,
      absent: "The API did not report a usable reserve for this pool.",
    };
  }

  return {
    label: "Reserve",
    value: formatUsdCompact(value),
    note: "one figure for the whole pool, not a depth-at-a-price series",
  };
}

/**
 * The fee tier, with the source it came from.
 *
 * The tier is not optional prose here: for every Solana pool sampled the API recorded none, so
 * the number on screen is usually the venue's typical tier rather than this pool's. The note is
 * `FEE_SOURCE_SHORT` — the same table the Discover card uses — so the two cannot word it
 * differently.
 */
function feeFact(snapshot: Snapshot | null): Fact {
  const fee = snapshot === null ? null : prefillFeeTier(snapshot);

  if (fee === null) {
    return {
      label: "Fee tier",
      value: null,
      absent: "No tier from the API and no typical tier recorded for this venue.",
    };
  }

  return {
    label: "Fee tier",
    value: `${formatPctPoints(fee.value * 100, 2)}`,
    note: FEE_SOURCE_SHORT[fee.source],
  };
}

/**
 * What the file actually contains: how much history, over which days.
 *
 * This replaces the design's "Pool Activity" panel — last swap, 24h swaps, unique traders, fee
 * revenue. None of those four is in a snapshot: the file records candles, not trades, so the
 * swap count and the trader count do not exist and the fee revenue would be a new calculation
 * over a tape this page does not read. What the file does carry is its own extent, which is the
 * question a reader planning a run actually asks: how far back does this pool go?
 */
export function recordedFacts(row: DiscoverRow, history: PoolHistory): readonly Fact[] {
  const { snapshot, entry } = row;
  const day = snapshot?.series.day ?? [];
  const hour = snapshot?.series.hour ?? null;
  const oldest = day[0];
  const newest = day.at(-1);

  return [
    { label: "Daily candles", value: `${String(day.length)} rows`, note: `index records ${String(entry.candles)} days` },
    {
      label: "Hourly candles",
      value: hour === null ? null : `${String(hour.length)} rows`,
      absent: "No hourly series was recorded, so only the daily series can be read.",
    },
    {
      label: "Oldest candle",
      value: oldest === undefined ? null : candleDate(oldest[0]),
      absent: "The snapshot holds no daily candle.",
    },
    {
      label: "Newest candle",
      value: newest === undefined ? null : candleDate(newest[0]),
      absent: "The snapshot holds no daily candle.",
    },
    { label: "Committed days", ...committedDays(history) },
  ];
}

/** How many snapshot files this repository holds for the pool. */
function committedDays(history: PoolHistory): { value: string | null; absent?: string } {
  if (history.status === "ready") {
    const count = history.entries.filter((entry) => entry.pool === history.pool).length;
    return { value: `${String(count)} ${count === 1 ? "snapshot" : "snapshots"}` };
  }
  if (history.status === "error") {
    return { value: null, absent: `The index could not be read: ${history.message}` };
  }
  return { value: null, absent: "The index is still being read." };
}
