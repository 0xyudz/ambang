/**
 * The four readings the design puts across the top of a pool's page.
 *
 * ## Why these four and not the card's five
 *
 * The Discover card prints TVL, volume, fee, history and age in one row, because a reader
 * scanning a list compares those five across pools. This page has one pool, so the comparison
 * is gone and the question becomes "what is this pool and what is in the file". The design's top
 * row answers that with four independent readings — liquidity, volume, fee, mechanism — and each
 * is a different kind of fact, which is why they are `Kpi` cards rather than one strip.
 *
 * ## Why the note is required on every card
 *
 * `$2.2 M` on its own is the shape this product forbids: a reader cannot tell whether the number
 * is this pool's reserve, this page's total, or the whole market. Each note names the scope and,
 * where it matters, the fact that makes the number less than it looks — volume is the last
 * recorded candle's, not a live 24-hour figure, and the reserve is one number for the whole pool
 * rather than a depth-at-a-price series.
 *
 * ## Why the readings take a snapshot and not a row
 *
 * The pool's own page and the Planner's overview show the same four figures about the same pool,
 * and they must not be able to disagree. All four are derived from the snapshot alone, so the
 * derivation takes the snapshot; `poolKpis` is the row-shaped wrapper the pool page uses. A second
 * copy of these four in the Planner would be a second answer to one question, and the copy that
 * drifts is always the one on the page nobody opened that day.
 */
import { Icon } from "../../components/Icon.js";
import { FEE_SOURCE_SHORT } from "../../../../core/format/fee-source.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdCompact } from "../../../../core/format/usd.js";
import { prefillFeeTier } from "../../state/fee-prefill.js";
import { mechanismWord } from "./card-links.js";
import type { Kpi } from "../../components/Kpi.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function poolKpis(row: DiscoverRow): readonly Kpi[] {
  return snapshotKpis(row.snapshot);
}

/** The same four readings, for a caller that has a snapshot but no Discover row. */
export function snapshotKpis(snapshot: Snapshot | null): readonly Kpi[] {
  return [
    {
      icon: <Icon name="droplet" />,
      label: "Reserve",
      ...reserveOf(snapshot),
      note: "One reserve figure for the whole pool, as the API reported it. Reserve is not depth at a price.",
    },
    {
      icon: <Icon name="chart" />,
      label: "Volume, last candle",
      ...volumeOf(snapshot),
      note: "Traded volume of the newest recorded day. Not a live 24-hour figure and not liquidity.",
    },
    {
      icon: <Icon name="percent" />,
      label: "Fee tier",
      ...feeOf(snapshot),
      note: "The tier a run would charge, with where it came from.",
    },
    {
      icon: <Icon name="grid" />,
      label: "Mechanism",
      ...mechanismOf(snapshot),
      note: "What the snapshot recorded. Whether a run is authorized is a separate decision.",
    },
  ];
}

type Reading = Pick<Kpi, "value"> & { readonly absent?: string };

function reserveOf(snapshot: Snapshot | null): Reading {
  const raw = snapshot?.pool.reserveInUsd ?? null;
  const value = raw === null ? Number.NaN : Number(raw);

  if (!Number.isFinite(value)) {
    return { value: null, absent: "The API did not report a usable reserve for this pool." };
  }

  return { value: formatUsdCompact(value) };
}

function volumeOf(snapshot: Snapshot | null): Reading {
  const last = snapshot?.series.day.at(-1);
  if (last === undefined) {
    return { value: null, absent: "The snapshot holds no daily candle." };
  }

  return { value: formatUsdCompact(last[5]) };
}

function feeOf(snapshot: Snapshot | null): Reading {
  const fee = snapshot === null ? null : prefillFeeTier(snapshot);
  if (fee === null) {
    return {
      value: null,
      absent: "No tier from the API and no typical tier recorded for this venue.",
    };
  }

  return { value: `${formatPctPoints(fee.value * 100, 2)} (${FEE_SOURCE_SHORT[fee.source]})` };
}

function mechanismOf(snapshot: Snapshot | null): Reading {
  const type = snapshot?.pool.type ?? null;
  if (type === null) {
    return { value: null, absent: "No snapshot was readable, so nothing was identified." };
  }

  return { value: mechanismWord(type) };
}
