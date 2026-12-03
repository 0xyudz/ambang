/**
 * Section 3: what the product refuses to do.
 *
 * ## Why these are written as refusals, not as missing features
 *
 * "No routing" is a boundary the product chose. "Routing is not implemented yet"
 * would invite a reader to wait for it, and would suggest the boundary is an accident
 * rather than the reason the tool can make the claim it makes: a range verdict is only
 * trustworthy if the product never moves funds.
 *
 * ## Why the token verdict is the one with a long explanation
 *
 * The one-question contract is the product's defining constraint — every verdict,
 * score and log is about the *position*, never the token. It is also the easiest one
 * for a reader to disbelieve, because most tools in this category do score tokens. So
 * it gets the structural evidence: there is no token field in the score's inputs.
 */

const REFUSALS = [
  {
    id: "no-routing",
    claim: "It does not route a trade or build a transaction.",
    why: "Ambang answers whether a range is right. It never moves funds.",
  },
  {
    id: "no-signing",
    claim: "It does not sign anything with your wallet.",
    why: "The only on-chain action in the repository is stamping a receipt hash to a memo, and it is a separate CLI.",
  },
  {
    id: "no-token-verdict",
    claim: "It never scores a token.",
    why: "Every verdict, score and log is about the position. There is no token price, market cap or holder count anywhere in the score's inputs.",
  },
  {
    id: "no-prediction",
    claim: "It does not predict a price.",
    why: "Every figure is a replay of recorded candles against the position you described.",
  },
  {
    id: "no-apr",
    claim: "It does not aggregate an APR.",
    why: "An APR is a past result on a range that may not be yours. The rolling screen reports the spread of outcomes instead.",
  },
] as const;

export function MethodRefusals() {
  return (
    <section className="method" aria-labelledby="refuses-heading">
      <h2 id="refuses-heading">What Ambang does not do</h2>
      <ul className="method__refusals">
        {REFUSALS.map((item) => (
          <li key={item.id} className="method__refusal">
            <span className="method__refusal-claim">{item.claim}</span>{" "}
            <span className="method__refusal-why">{item.why}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
