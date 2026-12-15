/**
 * The state a Historical Market Analysis link lands in when it named no address.
 *
 * ## Why this is the only pre-data message left
 *
 * There used to be a second one, `NotInCatalogue`, which refused any address the committed
 * catalogue did not hold. It was removed when this module learned to read the history
 * endpoint directly: a pool outside the catalogue still has candles, and the registry
 * decides whether *verified execution* may be recorded for a pool, not whether a reader may
 * look at its price history. The refusal was a gate where no gate belonged, and its wording
 * ("this module needs the committed record to say which pool it is looking at") was a claim
 * about the module that stopped being true.
 *
 * ## Why "no pool" is still a page and not a fetch
 *
 * It is a fact about the link rather than about a pool: the address segment was missing or
 * malformed, so there is nothing to fetch and no subject to render figures against. A page
 * that guessed an address would be answering a question the reader did not ask.
 */
import { ResearchBack, ResearchModuleShell } from "./ResearchShell.js";

export function NoPool() {
  return (
    <ResearchModuleShell
      module="Historical Market Analysis"
      title="This Link Names No Pool"
      lede={
        "Historical market analysis is about one pool, and this address named none. Choose a " +
        "pool on the Research page and open this module from there."
      }
    >
      <ResearchBack />
    </ResearchModuleShell>
  );
}
