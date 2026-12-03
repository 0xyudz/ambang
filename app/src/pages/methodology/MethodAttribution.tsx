/**
 * Section 5: attribution.
 *
 * ## Why this is separate from the footer's attribution link
 *
 * The Coingecko terms attach to the data, and this is the page that describes what the
 * data is used for. The footer link exists on every screen that renders a pool; this
 * section exists once, and says the thing the link cannot: which endpoints were read,
 * that the responses are committed to disk, and that every derived figure is
 * Ambang's own.
 *
 * ## Why it names the directory
 *
 * "Committed to `data/snapshots/`" is what makes the reproducibility claim checkable:
 * a reader can open the file, run `npm run verify -- <receipt>` against a receipt, and
 * get the same hash. A citation without the location would be a promise rather than a
 * path.
 */

export function MethodAttribution() {
  return (
    <section className="method" aria-labelledby="attribution-heading">
      <h2 id="attribution-heading">Where the data comes from</h2>
      <p>
        Pool metadata, daily OHLCV and reserve values are read from the{" "}
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
          Coingecko Onchain API
        </a>{" "}
        and committed to <code>data/snapshots/</code> so a result can be reproduced
        without a key or a network. Each snapshot records the exact endpoint, the
        parameters sent and the response status that produced it.
      </p>
      <p>
        Every derived figure — impermanent loss, fee band, costs, the health score — is
        computed by Ambang from that data. None of them is a Coingecko field.
      </p>
    </section>
  );
}
