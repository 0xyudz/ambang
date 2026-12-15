/**
 * What the Planner landing page can state about a pool before anything is run.
 *
 * ## Why the landing page previews a position at all
 *
 * The design sheet's right-hand panel is the position form itself — a price range, a size and a
 * Run control. This page cannot be that form: the form is a screen of its own, and two editable
 * copies of one position is how a reader ends up running something other than what they typed.
 *
 * What it *can* do is show the position the product would open with, computed the same way the
 * form computes it: `defaultPosition` builds the parameters, `previewBounds` turns the width into
 * two prices against the same entry candle, and `shareReading` states what share of the pool the
 * size would be. A reader therefore sees the real range and the real size before deciding whether
 * to open the form, and every number here is the number the form will show.
 *
 * ## Why the fee tier can refuse the whole preview
 *
 * `defaultPosition` returns `null` when the venue has no recorded tier and no configured typical
 * one — which is true of the committed PancakeSwap pool. A preview built anyway would have to
 * invent a fee, and a fee is what the run charges. So the absence travels up and the panel says
 * why, rather than printing a range for a position that cannot be built.
 */
import { prefillFeeTier } from "../../state/fee-prefill.js";
import { previewBounds } from "../configurator/bounds-preview.js";
import { shareReading } from "../configurator/share-reading.js";
import { candleDate } from "../discover/pool-facts.js";
import {
  DEFAULT_LOOKBACK_DAYS,
  DEFAULT_SIZE_USD,
  DEFAULT_WIDTH_PCT,
  defaultPosition,
} from "../position/position-defaults.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdPrice } from "../../../../core/format/usd.js";
import type { BoundsPreviewResult } from "../configurator/bounds-preview.js";
import type { ShareReading } from "../configurator/share-reading.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** The position the form would open with, and what it resolves to before it is run. */
export type PlanPreview = {
  /** The parameters, or `null` when this venue has no fee tier to build one from. */
  readonly params: SimParams | null;
  /** The width the bounds were computed at, whether it came from the params or the default. */
  readonly widthPct: number;
  /** The lookback the bounds were computed over. */
  readonly lookback: number;
  /** The two prices, or the reason they cannot be stated. */
  readonly bounds: BoundsPreviewResult;
  /** The position's share of the pool, or the reason it cannot be stated. */
  readonly share: ShareReading;
  /** Why no position could be built, when `params` is `null`. */
  readonly blocked: string | null;
};

export function planPreview(snapshot: Snapshot): PlanPreview {
  const params = defaultPosition(snapshot);
  const widthPct = params?.widthPct ?? DEFAULT_WIDTH_PCT;
  const lookback = params?.lookbackDays ?? Math.min(DEFAULT_LOOKBACK_DAYS, snapshot.series.day.length);
  const size = params?.size ?? DEFAULT_SIZE_USD;

  return {
    params,
    widthPct,
    lookback,
    bounds: previewBounds(snapshot.series.day, widthPct, lookback),
    share: shareReading(String(size), readTvl(snapshot)),
    blocked: params === null ? noTier(snapshot) : null,
  };
}

/**
 * Why a position cannot be built, in the reader's terms.
 *
 * The two branches are different facts with different remedies: a venue with no configured
 * typical tier needs the operator to add one, and a snapshot whose tier field is unreadable needs
 * the recording re-taken. Merging them into "no fee" would point the reader at the wrong fix.
 */
function noTier(snapshot: Snapshot): string {
  const tier = prefillFeeTier(snapshot);

  if (tier !== null) {
    return (
      "The position could not be built from this snapshot even though a fee tier is known. " +
      "Open the form to enter the parameters yourself."
    );
  }

  return (
    `No fee tier is recorded for this pool and this build configures no typical tier for ` +
    `${snapshot.pool.dex ?? "this venue"}, so no position can be built without one. A fee is what ` +
    "the run charges; guessing it would make every figure downstream a guess."
  );
}

/** The pool's reserve as a number, or `null` when the API's string is not one. */
export function readTvl(snapshot: Snapshot): number | null {
  const parsed = Number(snapshot.pool.reserveInUsd);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** The move between the last two recorded closes: a measurement, never a live 24-hour figure. */
export type LastMove = {
  readonly close: string | null;
  readonly change: string | null;
  /** Why there is no change. Required whenever `change` is `null`. */
  readonly absent: string | null;
  /** The day the close belongs to, or `null` when the file holds no candle. */
  readonly day: string | null;
};

export function lastMove(snapshot: Snapshot): LastMove {
  const rows = snapshot.series.day;
  const last = rows.at(-1);
  const prior = rows.at(-2);

  if (last === undefined) {
    return {
      close: null,
      change: null,
      absent: "The snapshot holds no daily candle, so there is no close to report.",
      day: null,
    };
  }

  const close = formatUsdPrice(last[4]);
  if (prior === undefined || prior[4] === 0) {
    return {
      close,
      change: null,
      absent: "Two closes are needed for a change, and this snapshot records fewer than two.",
      day: candleDate(last[0]),
    };
  }

  const pct = (last[4] / prior[4] - 1) * 100;
  const sign = pct > 0 ? "+" : "";

  return {
    close,
    change: `${sign}${formatPctPoints(pct, 2)}`,
    absent: null,
    day: candleDate(last[0]),
  };
}
