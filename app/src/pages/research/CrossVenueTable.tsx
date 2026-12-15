/**
 * The comparison table: metrics down the side, pools across the top.
 *
 * ## Why a metric row carries the verdict and a cell carries only a reading
 *
 * "Is this metric comparable?" is a question about the whole row, answered by looking at
 * every pool's reading of it. A cell can only say what that pool reported. Putting a
 * verdict in a cell would make one column disagree with another about whether the same
 * measurement is comparable, so the row owns the verdict and the cells own the values.
 *
 * ## Why a not-comparable row prints no number
 *
 * The module's promise is that no number is shown when a metric cannot be compared. A row
 * whose verdict is anything other than comparable or partial has no agreed measurement
 * behind it, so a figure under it is a figure a reader will compare anyway — which is
 * exactly what the verdict just said must not happen. Each cell therefore prints a dash
 * and the row prints the reason once.
 *
 * What each pool *did* report is not lost: the reason names the dimension that failed, and
 * a row that is `partial` still shows the pools that do carry the metric, because those
 * readings are the comparison. Withholding a number here is a statement about
 * comparability, not a claim that the source had no data.
 *
 * ## Why the reason lives inside the row header and not in a trailing cell
 *
 * It used to be a fifth `<td>` in a table whose `<thead>` declared four columns (the
 * metric plus one per pool). Measured on the live page, every metric row rendered four
 * cells against a three-column header at two pools — a row wider than the table's own
 * column model. A screen reader announcing "row 4 of 9, 4 of 3 columns" is reading a
 * table that does not add up, and the extra cell has no header to be read against.
 *
 * Putting the reason under the metric inside the `<th scope="row">` fixes the count and
 * keeps the semantics the module wants: the reason is part of the row's judgement, not a
 * value belonging to one pool. It also means the reason is announced when the row header
 * is read, which is where a reader asks the question the reason answers.
 *
 * ## Why a column header names the venue and the address, not just the pair
 *
 * Two pools matching one pair both rendered `<th scope="col">SOL / USDC</th>`. Two columns
 * with the same name are indistinguishable in the accessibility tree: a reader moving by
 * column hears the same words twice and cannot tell which pool a figure belongs to. Each
 * header therefore carries the venue and a shortened address as well as the pair.
 */
import { COMPARABILITY_LABEL } from "./cross-venue-comparability.js";
import { METRIC_LABELS } from "./cross-venue-metric-keys.js";
import { truncateMiddle } from "../discover/CopyableAddress.js";
import { mechanismWord } from "../discover/card-links.js";
import type { ComparableMetric } from "./cross-venue-comparability.js";
import type { MetricRow, PoolSide } from "./useCrossVenueIntelligence.js";
import { ScrollableTable } from "../../components/ScrollableTable.js";

export function CrossVenueTable({
  sides,
  rows,
}: {
  readonly sides: readonly PoolSide[];
  readonly rows: readonly MetricRow[];
}) {
  return (
    <ScrollableTable
      label="Metric comparison across pools"
      className="research-table-container"
    >
      <table className="research-table research-table--comparison">
        <caption>
          Metric comparison across {sides.length} pool{sides.length === 1 ? "" : "s"} — each
          metric carries its own comparability verdict and reason
        </caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            {sides.map((side) => (
              <th key={side.poolAddress} scope="col">
                <ColumnName side={side} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <IdentityRows sides={sides} />
          {rows.map((row) => (
            <MetricTableRow key={row.key} row={row} sides={sides} />
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  );
}

/**
 * A column's pool, named by venue and shortened address so two columns never collide.
 *
 * The shortening is `truncateMiddle`, the same function the copy control uses, so a reader who
 * has seen the address on the pool page recognises the same head and tail here.
 */
function ColumnName({ side }: { readonly side: PoolSide }) {
  return (
    <>
      <span className="research-table__pool-name">{side.dexName}</span>
      <span className="research-table__pool-address">
        {truncateMiddle(side.poolAddress)}
      </span>
    </>
  );
}

/** The three identity rows, which are facts about each pool rather than comparisons. */
function IdentityRows({ sides }: { readonly sides: readonly PoolSide[] }) {
  return (
    <>
      <tr>
        <th scope="row">Source</th>
        {sides.map((side) => (
          <td key={side.poolAddress}>{SOURCE_LABEL[side.source]}</td>
        ))}
      </tr>
      <tr>
        <th scope="row">Venue / DEX</th>
        {sides.map((side) => (
          <td key={side.poolAddress}>{side.dexName}</td>
        ))}
      </tr>
      <tr>
        <th scope="row">Mechanism</th>
        {sides.map((side) => (
          <td key={side.poolAddress}>{mechanismLabel(side.mechanism)}</td>
        ))}
      </tr>
      <tr>
        <th scope="row">Pool address</th>
        {sides.map((side) => (
          <td key={side.poolAddress} className="research-table__code">
            {side.poolAddress}
          </td>
        ))}
      </tr>
    </>
  );
}

/**
 * Where each side's evidence came from, in the reader's terms.
 *
 * Printed as a row rather than a badge on the column header because it is a fact about the whole
 * column, and because the difference is not cosmetic: a live side carries a price, a liquidity
 * figure and a 24h volume that no committed snapshot records, and it has no recorded mechanism
 * or fee tier. A reader comparing two columns without knowing which is which would read an
 * absent mechanism as a finding about the pool.
 */
const SOURCE_LABEL: Readonly<Record<PoolSide["source"], string>> = {
  committed: "Committed catalogue record",
  live: "Live market record (no committed record)",
};

/** One metric row: its label, its verdict, its reason, and each pool's own reading. */
function MetricTableRow({
  row,
  sides,
}: {
  readonly row: MetricRow;
  readonly sides: readonly PoolSide[];
}) {
  return (
    <tr>
      <th scope="row" className="research-table__metric-cell">
        <span className="research-table__metric">{METRIC_LABELS[row.key]}</span>
        <span className={`research-verdict research-verdict--${row.verdict.comparability}`}>
          {COMPARABILITY_LABEL[row.verdict.comparability]}
        </span>
        <span className="research-table__reason">{row.verdict.reason}</span>
      </th>
      {sides.map((side) => (
        <td key={side.poolAddress}>{readingOf(side, row.key, row.verdict)}</td>
      ))}
    </tr>
  );
}

/**
 * Whether the row's verdict is one that permits a figure to be shown.
 *
 * Only these two say the measurement was actually established. Every other verdict —
 * insufficient data, not comparable, unverified identity — says it was not.
 */
function showsFigures(verdict: ComparableMetric): boolean {
  return verdict.comparability === "comparable" || verdict.comparability === "partial";
}

/**
 * What one pool reported for a metric, or a dash when nothing may be shown.
 *
 * A dash has two causes and the row's reason distinguishes them: this pool reported
 * nothing, or the row as a whole could not be compared. Neither case prints a number.
 */
function readingOf(side: PoolSide, key: MetricRow["key"], verdict: ComparableMetric): string {
  if (!showsFigures(verdict)) return "—";

  const reading = side.readings[key];
  if (!reading.present) return "—";
  return reading.value ?? "—";
}

/**
 * The mechanism a committed snapshot recorded, in the reader's terms.
 *
 * `null` is worded as "Not recorded" rather than through `mechanismWord`'s "Mechanism unknown",
 * because in this table the absence has a specific cause the Source row above already names: the
 * side is a live record and carries no snapshot at all. Every *present* value goes through
 * `mechanismWord`, which is what stops this cell from disagreeing with the pool card and the
 * passport about what `clmm`, `cp` and an unrecognised string are called.
 */
function mechanismLabel(mechanism: string | null): string {
  if (mechanism === null) return "Not recorded";
  return mechanismWord(mechanism);
}
