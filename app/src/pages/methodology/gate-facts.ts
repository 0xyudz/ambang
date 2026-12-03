/**
 * The measured Phase 0 facts the methodology page and the limitations quote.
 *
 * ## Why these are constants and not a scan
 *
 * `docs/gates.md` is a hand-written record of live API responses: there is nothing in
 * the repository to count for "how many pools returned a fee field". The numbers are
 * therefore stated once here, and `tests/unit/app/methodology/gate-facts.test.ts`
 * asserts each one against that document — so a figure that changes there and not
 * here fails the suite.
 *
 * ## Why the wording matters more than the number
 *
 * "0 of 12 across 7 DEXes" is a total failure, and it is the reason the fee tier is a
 * user-editable input rather than an API read. Stating it as "most pools" would turn
 * a structural finding into a rounding detail, and the product's fee story would stop
 * making sense.
 */

export const GATE_FACTS = {
  /** G2: pools with a non-null `pool_fee_percentage`, of those sampled. */
  feePoolsSampled: 12,
  feePoolsNonNull: 0,
  feeDexesSampled: 7,
  /** G3: the deepest daily history observed anywhere on Solana. */
  bestDepthDays: 625,
  /** G3: the depth of a typical deep SOL/USDC pool. */
  typicalDepthDays: 183,
} as const;
