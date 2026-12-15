/**
 * One settled read, resolved into the rows this page is actually about.
 *
 * ## Why this is a value and not three components each filtering for themselves
 *
 * The mockup's Discover is three bands over one set of rows: a KPI row, a shortlist beside a
 * distribution, and the table. Each band has to agree with the other two about *which* rows it
 * is summarising, and the asset lane is the thing that decides that — it narrows the page that
 * arrived, so the summary above the table and the table itself must be narrowed identically or
 * the page states two different totals for one list.
 *
 * Before this module each surface called `filterByAsset` on its own copy. That is one line in
 * three places, which is exactly the shape that drifts: the day one of them passes a different
 * catalogue, the KPI row and the table disagree and nothing catches it. So the resolution
 * happens once, here, and the bands take the result.
 *
 * ## Why the counts are kept beside the rows
 *
 * `fetched` and `shown` are different numbers and the page has to say both: "none of the 20 rows
 * is in the lane" is a real answer, while "0 rows" alone would read as an empty ranking. The
 * addresses travel too, because the lane note needs to know whether the catalogue was read at
 * all — a lane that could not be evaluated is not an empty lane.
 *
 * ## Why the lane itself travels
 *
 * The lane is what produced `shown`, so a surface explaining why the table is shorter than the
 * page needs the lane's name to say it. Carrying it here means `ReadOutput` no longer takes
 * `lane` as a second prop that could disagree with the rows it is describing.
 */
import { filterByAsset, stockAddresses } from "./stock-lane.js";
import { catalogueOf } from "./useStockCatalogue.js";
import type { AssetLane } from "./AssetControl.js";
import type { StockState } from "./useStockCatalogue.js";
import type { PoolRead, ReadRequest } from "./usePoolRead.js";
import type { Completeness, MarketPoolRecord } from "../../../../core/types/market-data.js";

/** What one settled read means for this page. */
export type LiveView = {
  /** The request that produced the rows, so no label can describe a different one. */
  readonly request: ReadRequest;
  /** The lane that narrowed them, so the table can name what shortened it. */
  readonly lane: AssetLane;
  /** The provider's own sentence about what the list covers, quoted verbatim. */
  readonly scope: string;
  readonly completeness: Completeness;
  /** The rows after the asset lane: what every band on the page summarises. */
  readonly shown: readonly MarketPoolRecord[];
  /** How many rows arrived, before the lane. */
  readonly fetched: number;
  readonly addresses: ReadonlySet<string>;
};

/**
 * The view, or `null` while there is nothing to describe.
 *
 * `null` covers idle, loading and failed. None of the three is a page of rows, and a band that
 * drew four zero-valued cards for them would be reporting a measurement it does not have — the
 * loading skeleton and the failure sentence belong to the panel that owns the read, and they
 * already say which of the three it is.
 */
export function liveViewOf(
  read: PoolRead,
  lane: AssetLane,
  stock: StockState,
): LiveView | null {
  if (read.state.status !== "ready") return null;

  const { payload, request } = read.state;
  const addresses = stockAddresses(catalogueOf(stock));

  return {
    request,
    lane,
    scope: payload.scope,
    completeness: payload.completeness,
    shown: filterByAsset(payload.records, lane, addresses),
    fetched: payload.records.length,
    addresses,
  };
}
