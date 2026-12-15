/**
 * What Discover says it is, in one block.
 *
 * ## Why the lede is its own component
 *
 * The page has to state three separate things before a reader sees a row: that the
 * lists are read live from CoinGecko, that the search box also reads the committed
 * Ambang catalogue, and that live market data does not authorise a simulation. Those
 * are three sentences that must stay true together — a page that mentioned live data
 * but dropped the last clause would be the single most damaging omission on the
 * screen. Keeping them in one component means the omission has to be a deliberate
 * edit to a named thing.
 *
 * ## Why the title is "Discover" and not "Pools Ambang can read"
 *
 * The design sheet titles the screen Discover, and the rail's own item is Discover: a reader
 * who clicks a word and lands on a page headed by a different phrase has to check that they
 * arrived. The old title was written when this page was the committed catalogue's browse view,
 * and "can read" meant "has a snapshot for"; the page is now a live discovery surface whose
 * rows mostly have no snapshot at all, so the phrase had also stopped being true of what is
 * below it. The three claims it carried are in the lede, where they are sentences rather than a
 * title that has to do two jobs.
 *
 * ## Why it no longer says "the catalogue below is data/index.json"
 *
 * Because that is no longer what is below. The page used to lead with a browsable
 * list of the pools that happen to have a committed snapshot, and that list was the
 * page's body; the live panels were buttons underneath it. Discover now opens on live
 * CoinGecko data, so a sentence pointing at a committed catalogue would describe a
 * section that is not there. The committed catalogue has not gone away — it is what
 * the search box compares against — so the lede names it in that role rather than as
 * the thing below.
 *
 * ## Why the head is the shared `ScreenHead` and not a private one
 *
 * Discover is the root of the crumb every other screen climbs back to, so its own crumb is
 * just `Home` — which would be a link to the page being read. `ScreenHead` renders the
 * trailing element as `aria-current="page"` text for exactly that case, so passing an empty
 * trail produces `Home › Discover` with no dead link.
 */
import { ScreenHead } from "../../components/ScreenHead.js";

export function DiscoverHeader() {
  return (
    <ScreenHead
      trail={[]}
      title="Discover"
      lede="Explore Solana liquidity pools with live CoinGecko data. The search box also compares the committed Ambang catalogue, and its results are market data only — they never authorise a simulation."
    />
  );
}
