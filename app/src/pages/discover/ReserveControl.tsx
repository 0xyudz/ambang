/**
 * The megafilter's own controls: a liquidity floor and a ranking.
 *
 * ## Why this is a separate component from the panel
 *
 * The panel's job is to say what the list is and render it; these two controls only
 * exist for one of the four rankings. Keeping them apart means the panel does not carry a
 * branch that is dead for three quarters of its states, and each control's `onChange`
 * reads as "re-run the filter with this value" rather than as a mutation buried in a
 * render.
 *
 * ## Why there is no wrapper element here
 *
 * These two selects live inside a `Scope` in the page's single filter bar, which already
 * supplies the group box and the sub-label ("Sent to CoinGecko"). A wrapper here would be
 * a second flex container inside the first, and the two would then have to agree about
 * wrapping at 375px — so this returns the two fields and nothing else.
 *
 * ## Why every change re-reads instead of filtering locally
 *
 * The filter is the provider's. Applying it to the twenty rows already on screen
 * would answer "which of these twenty are deep" — a different question from "which
 * pool is deepest", and one whose answer is silently wrong whenever the deepest pool
 * is not in the page already fetched. Each control therefore issues a new request
 * with the new bound, which is what makes the ranking a provider fact.
 *
 * ## Why the reserve floor omits the parameter at zero
 *
 * `reserve_in_usd_min=0` is a bound the provider would apply literally. Omitting it
 * means "no floor", which is what the reader chose, and it keeps the request the same
 * shape as a plain unfiltered read.
 *
 * ## Why the two selects are their own components
 *
 * Each one owns a single choice and the sentence describing it. Combined in one
 * function the pair was 59 lines of markup whose two `onChange` handlers looked
 * alike enough to be edited inconsistently; apart, each handler takes exactly one
 * value from its own control and forwards it beside the other's current value.
 *
 * ## Why the sort is read from the request rather than from a prop
 *
 * One `ReadRequest` carries both values, so the two handlers cannot disagree about which
 * sort is in force. `sort` is optional on that type because the feeds carry none, and
 * this control is only rendered for the megafilter — but the fallback names the
 * megafilter's own first sort rather than leaving a value the select cannot show.
 */
import { RESERVE_FLOORS, defaultSortOf } from "./discovery-controls.js";
import { SORTS_BY_LIST, SORT_LABELS } from "./usePoolRead.js";
import type { DiscoverySort } from "../../state/market-client.js";
import type { PoolRead, ReadRequest } from "./usePoolRead.js";

export function ReserveControl({
  read,
  request,
  busy,
}: {
  readonly read: PoolRead;
  readonly request: ReadRequest;
  readonly busy: boolean;
}) {
  return (
    <>
      <LiquidityFloor read={read} request={request} busy={busy} />
      <RankBy read={read} request={request} busy={busy} />
    </>
  );
}

/** The minimum-liquidity bound, as the four floors the product offers. */
function LiquidityFloor({
  read,
  request,
  busy,
}: {
  readonly read: PoolRead;
  readonly request: ReadRequest;
  readonly busy: boolean;
}) {
  return (
    <label className="ui-field">
      <span>Minimum liquidity</span>
      <select
        className="ui-select"
        disabled={busy}
        value={String(request.minReserveUsd ?? 0)}
        onChange={(event) => {
          const floor = Number(event.target.value);
          read.load({
            kind: "megafilter",
            sort: request.sort ?? defaultSortOf("megafilter"),
            ...(floor === 0 ? {} : { minReserveUsd: floor }),
          });
        }}
      >
        {RESERVE_FLOORS.map((floor) => (
          <option key={floor.value} value={String(floor.value)}>
            {floor.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The ranking, restricted to the megafilter's offered sorts. */
function RankBy({
  read,
  request,
  busy,
}: {
  readonly read: PoolRead;
  readonly request: ReadRequest;
  readonly busy: boolean;
}) {
  return (
    <label className="ui-field">
      <span>Rank by</span>
      <select
        className="ui-select"
        disabled={busy}
        value={request.sort ?? defaultSortOf("megafilter")}
        onChange={(event) => {
          read.load({
            kind: "megafilter",
            sort: event.target.value as DiscoverySort,
            ...(request.minReserveUsd === undefined ? {} : { minReserveUsd: request.minReserveUsd }),
          });
        }}
      >
        {SORTS_BY_LIST.megafilter.map((sort) => (
          <option key={sort} value={sort}>
            {SORT_LABELS[sort]}
          </option>
        ))}
      </select>
    </label>
  );
}
