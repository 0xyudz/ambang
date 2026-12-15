/**
 * Every reading a pool's page asks for and the committed file did not supply.
 *
 * ## Why this is its own module
 *
 * The three fact cards each print an absence in the place the reading would have been, which is
 * where a reader meets it. But the page also closes with a panel that answers a different
 * question — "what is this record missing, in one place?" — and answering it by scanning three
 * cards for italic sentences is work the page should do for the reader.
 *
 * The list is *derived* from the same three builders the cards render, never restated: a panel
 * that kept its own list of gaps could claim a figure is missing that a card above is printing,
 * and the two would drift the first time a fact was added to one and not the other.
 */
import { identityFacts, metricFacts, recordedFacts } from "./pool-facts.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { Fact } from "./pool-facts.js";
import type { PoolHistory } from "./usePoolHistory.js";

/**
 * The absences, in the page's own order: identity, then metrics, then the file's extent.
 *
 * A fact counts as absent when its `value` is `null`. That is the same test `FactCard` uses to
 * choose between the reading and its reason, so a row here and a row there cannot disagree about
 * whether a measurement exists.
 */
export function absentFacts(row: DiscoverRow, history: PoolHistory): readonly Fact[] {
  return [...identityFacts(row), ...metricFacts(row), ...recordedFacts(row, history)].filter(
    (fact) => fact.value === null,
  );
}
