/**
 * The words and magnitudes the live panel uses, in one place.
 *
 * ## Why these are not literals in the component
 *
 * Several are load-bearing claims rather than labels. `LIST_LABELS` and `FEED_LABELS` name
 * which provider list is being read, `SORT_LABELS` names a real provider sort, and
 * `RESERVE_FLOORS` are the only reserve bounds the product offers — each one is something
 * the panel promises about the request it sent. Keeping them beside each other means a
 * reader can check the whole vocabulary at once, and a test can assert that every offered
 * sort is one the bridge accepts without rendering anything.
 *
 * ## Why the reserve floors are four fixed values
 *
 * The provider's `reserve_in_usd_min` takes any number. A free field would let a reader
 * type a bound they did not mean and spend a call learning that, and a slider would imply
 * a domain the product does not know — the real scale runs from a few dollars to tens of
 * billions. Four round floors cover what a reader actually asks for, and `0` is expressed
 * as "no floor" so the request omits the parameter rather than sending a zero bound.
 *
 * ## Why the four rankings have two label tables
 *
 * The two discovery lists take a sort and the two feeds do not. They are still four
 * buttons in one control row, but a single table would force one wording onto both
 * families — either the feeds would carry a "ranked by" promise their endpoint cannot
 * keep, or the discovery lists would lose the sort name a reader needs to interpret them.
 */
import { SORTS_BY_LIST, SORT_LABELS, isFeedKind } from "./usePoolRead.js";
import type { DiscoveryKind, DiscoverySort, FeedKind } from "../../state/market-client.js";
import type { ReadRequest } from "./usePoolRead.js";

/** The two discovery lists, and the words a control uses for each. */
export const LIST_LABELS: Readonly<Record<DiscoveryKind, string>> = {
  top: "Top pools by volume",
  megafilter: "Filter by liquidity",
};

/** The two feeds, and the words a control uses for each. */
export const FEED_LABELS: Readonly<Record<FeedKind, string>> = {
  new: "Newest pools",
  trending: "Trending pools",
};

/**
 * The four rankings in the order the panel offers them.
 *
 * One row rather than two groups of two: they are four answers to one question — "which
 * pools should I look at" — and splitting them into two panels made the second pair look
 * like a different kind of thing when they read the same records into the same table.
 */
export const READ_ORDER: readonly (DiscoveryKind | FeedKind)[] = [
  "top",
  "megafilter",
  "new",
  "trending",
];

/** The reserve floors offered, in USD. `0` means the parameter is omitted. */
export const RESERVE_FLOORS = [
  { value: 0, label: "No floor" },
  { value: 100_000, label: "$100k+" },
  { value: 1_000_000, label: "$1M+" },
  { value: 10_000_000, label: "$10M+" },
] as const;

/** The default sort for a list: its first offered value. */
export function defaultSortOf(kind: DiscoveryKind): DiscoverySort {
  return SORTS_BY_LIST[kind][0] ?? "h24_volume_usd_desc";
}

/** The button and failure wording for one ranking, whichever family it belongs to. */
export function readLabel(request: ReadRequest): string {
  if (isFeedKind(request.kind)) return FEED_LABELS[request.kind];
  return LIST_LABELS[request.kind];
}

/**
 * What the reader asked for, stated before the rows.
 *
 * The filter is repeated rather than left implicit in the controls, because the rows
 * are only interpretable with it: the same twenty pools mean different things under
 * "deepest" and "newest". A count with no filter is a ranking of an unknown question.
 *
 * A feed has no sort to name, so its sentence says what the feed is instead of claiming
 * an ordering the endpoint does not take.
 */
export function filterLine(request: ReadRequest): string {
  if (isFeedKind(request.kind)) return `${FEED_LABELS[request.kind]}, ranked by CoinGecko.`;

  const sort = SORT_LABELS[request.sort ?? "h24_volume_usd_desc"].toLowerCase();
  if (request.minReserveUsd === undefined) return `Ranked by ${sort}.`;

  const floor = `$${request.minReserveUsd.toLocaleString("en-US")}`;
  return `Ranked by ${sort}, with at least ${floor} of liquidity.`;
}

/**
 * The name of the table these rows are in.
 *
 * ## Why the table needs its own name
 *
 * A table can be scrolled away from the heading that introduced it, and a screen reader
 * offers its tables as a list by caption. "Live pools" would be a name shared by every
 * table on the page; the list and the sort are what make this one that one. It is
 * composed from the same two values `filterLine` and the label tables already state, so
 * the caption cannot describe a request other than the one that produced the rows.
 *
 * ## Why the feed case does not repeat the feed's name
 *
 * `filterLine` already opens with the feed's label ("Newest pools, ranked by CoinGecko."),
 * so prefixing it again would print the same two words twice in one name. The discovery
 * case does need the prefix, because there `filterLine` opens with "Ranked by …" and the
 * list being ranked is the fact the caption must add.
 */
export function tableCaption(request: ReadRequest): string {
  if (isFeedKind(request.kind)) return filterLine(request);
  return `${LIST_LABELS[request.kind]}: ${filterLine(request)}`;
}
