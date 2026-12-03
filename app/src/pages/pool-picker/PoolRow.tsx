import type { ReactNode } from "react";

import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";
import { FEE_SOURCE_SHORT } from "../../../../core/format/fee-source.js";
import { formatPct } from "../../../../core/format/pct.js";
import { prefillFeeTier } from "../../state/fee-prefill.js";
import {
  formatMissing,
  formatUsdCompact,
  missing,
  type MissingValue,
} from "../../../../core/format/usd.js";

/**
 * One pool row. Every figure comes from the committed snapshot or the index,
 * never from a live call. A value the data does not contain renders `—` with a
 * title that says why; `0` would be a claim nobody measured.
 *
 * Numbers go through `core/format` rather than a local `Intl` call, so the row
 * and the result screen cannot disagree about the locale or the compact units.
 * Absence goes through `missing()` for the same reason: a dash is a typed value
 * carrying its reason, not a string a component happens to print.
 */

type PoolRowProps = {
  readonly entry: SnapshotIndexEntry;
  readonly snapshot: Snapshot | null;
};

/** A dash or a figure, depending on what the data supports. */
type Figure = string | MissingValue;

const DEX_LABELS: Readonly<Record<string, string>> = {
  orca: "Orca",
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  "pancakeswap-v3-solana": "PancakeSwap v3",
  "meteora-dlmm-pro": "Meteora DLMM",
  pumpswap: "PumpSwap",
};

const FEE_SOURCE = FEE_SOURCE_SHORT;

export function PoolRow({ entry, snapshot }: PoolRowProps) {
  const content = <PoolRowContent entry={entry} snapshot={snapshot} />;

  if (entry.candles < 30) {
    return (
      <div
        className="pool-row pool-row--disabled"
        aria-disabled="true"
        title={`History is only ${entry.candles} days. Pick a pool with at least 30 days.`}
      >
        {content}
      </div>
    );
  }

  return (
    <a className="pool-row" href={`#/size?pool=${encodeURIComponent(entry.pool)}`}>
      {content}
    </a>
  );
}

function PoolRowContent({ entry, snapshot }: PoolRowProps) {
  return (
    <>
      <div className="pool-row__head">
        <span className="pool-row__title">
          {entry.name} · {dexLabel(entry.dex)}
          {entry.candles < 30 ? <span className="pool-row__badge">short history</span> : null}
        </span>
        <span className="pool-row__tvl num">{render(tvlFigure(snapshot))}</span>
      </div>
      <p className="pool-row__meta num">
        24h volume{" "}
        <span title="Volume of the last day stored in the snapshot, not a live figure.">
          {render(volumeFigure(snapshot))}
        </span>{" "}
        · tx {render(missing("The transaction count is not stored in the snapshot."))} · age{" "}
        {render(ageFigure(snapshot))}
      </p>
      <p className="pool-row__meta num">
        fee tier {render(feeFigure(snapshot))} · history {entry.candles} days
      </p>
    </>
  );
}

function tvlFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing("Snapshot not loaded yet.");
  // `reserveInUsd` is a string so the engine never loses precision. A compact
  // display figure does not need that precision, and this value is never fed
  // back into the engine.
  const value = Number(snapshot.pool.reserveInUsd);
  if (!Number.isFinite(value)) return missing("TVL is not available from the API.");
  return formatUsdCompact(value);
}

function volumeFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing("Snapshot not loaded yet.");
  const last = snapshot.series.day.at(-1);
  if (last === undefined) return missing("The snapshot has no candle.");
  return formatUsdCompact(last[5]);
}

function ageFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing("Snapshot not loaded yet.");
  const createdAt = snapshot.pool.poolCreatedAt;
  if (createdAt === null) return missing("Pool age is not available from the API.");

  const days = daysBetween(createdAt, snapshot.fetchedAt);
  if (days === null) return missing("The pool creation date cannot be read.");
  return `${days} days`;
}

function feeFigure(snapshot: Snapshot | null): Figure {
  if (snapshot === null) return missing("Snapshot not loaded yet.");
  const fee = prefillFeeTier(snapshot);
  if (fee === null) {
    return missing(
      "No fee tier from the API and no typical tier recorded for this venue. " +
        "Open the pool to enter its tier.",
    );
  }
  return `${formatPct(fee.value)} (${FEE_SOURCE[fee.source]})`;
}

/** Renders a figure, or the dash with its reason as a title. */
function render(figure: Figure): ReactNode {
  if (typeof figure === "string") return figure;
  return <span title={figure.reason}>{formatMissing(figure)}</span>;
}

function daysBetween(startIso: string, endIso: string): number | null {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

function dexLabel(dex: string | null): string {
  if (dex === null) return "unknown DEX";
  return DEX_LABELS[dex] ?? dex;
}
