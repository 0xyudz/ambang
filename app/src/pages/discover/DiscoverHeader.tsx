/**
 * What Discover says it is, in one block.
 *
 * ## Why the lede is its own component
 *
 * The page has to state three separate things before a reader sees a row: which
 * list is committed, that a live search exists, and that live market data does
 * not authorise a simulation. Those are three sentences that must stay true
 * together — a page that mentioned live data but dropped the last clause would be
 * the single most damaging omission on the screen. Keeping them in one component
 * means the omission has to be a deliberate edit to a named thing.
 *
 * It is also what keeps `DiscoverPage` inside its line budget, which is the
 * mechanical reason and the less interesting one.
 */

export function DiscoverHeader() {
  return (
    <header className="ui-page-head">
      <p className="ui-eyebrow">Discover</p>
      <h1 className="ui-page-head__title">Pools Ambang can read</h1>
      <p className="ui-page-head__lede">
        The catalogue below is <code>data/index.json</code>: pools with a committed snapshot.
        The live search reads CoinGecko through this deployment&apos;s own API, and its results
        are market data only — they never authorise a simulation.
      </p>
    </header>
  );
}
