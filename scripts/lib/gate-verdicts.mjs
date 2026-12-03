/**
 * The five Phase 0 verdicts, as pure functions.
 *
 * ## Why the thresholds live in a module and not in the script
 *
 * A gate is a claim with a number attached: "at least 50% non-null", "at least
 * 730 daily candles". Those numbers are the whole argument, and the one thing a
 * reader must be able to check. Putting them in a module that a test imports
 * means the boundary is asserted directly — `0.30` passes, `0.29` does not —
 * instead of being demonstrated by whatever the live API happened to return the
 * afternoon the script was run.
 *
 * ## Why every verdict carries its own evidence string
 *
 * `docs/gates.md` says evidence means concrete values, not adjectives. The same
 * rule applies to the script's output: a row that says FAIL without saying
 * "0 of 12 non-null across 7 DEXes" invites the reader to assume the script is
 * broken. The evidence is built next to the comparison, so the two cannot
 * disagree.
 *
 * ## What these functions deliberately do not do
 *
 * They do not fetch, retry, or decide whether a failure is fatal. A probe that
 * could not run is reported by `gates.mjs` as unmeasurable, never as a pass and
 * never as a zero — a gate nobody measured is not a failed gate, it is an
 * absent one, and the two must not look alike.
 */

/** The published pass criteria. Changing one changes the product's evidence. */
export const THRESHOLDS = Object.freeze({
  /** G1: the USD reading is credible inside this window. */
  g1RatioMin: 0.3,
  g1RatioMax: 3.0,
  /** G2: at least half of a ten-pool sample must carry a fee. */
  g2SampleSize: 10,
  g2MinShare: 0.5,
  /** G3: this many pools must reach this many daily candles. */
  g3MinPools: 3,
  g3MinDepthDays: 730,
  /** G4: a tokenized-stock pool counts when it has liquidity and depth. */
  g4MinPools: 3,
  g4MinTvlUsd: 50_000,
  g4MinCandles: 90,
  /** G5: a month of trades, each carrying a USD volume and a timestamp. */
  g5MinTrades: 100,
});

const DECIMALS = 4;

/**
 * `volume / window`. Returns `null` rather than a number when the window is
 * missing or zero: a ratio against nothing is not `Infinity`, it is unknown.
 */
export function volumeRatio(volumeUsd, windowUsd) {
  if (!Number.isFinite(volumeUsd) || !Number.isFinite(windowUsd) || windowUsd <= 0) return null;
  return volumeUsd / windowUsd;
}

/**
 * What the G1 ratio would be if the volume column were denominated in base-token
 * units instead of USD. The discriminator: if the measured ratio is near 1 and
 * this one is an order of magnitude away, the column is USD.
 */
export function tokenAlternative(basePriceUsd) {
  if (!Number.isFinite(basePriceUsd) || basePriceUsd <= 0) return null;
  return 1 / basePriceUsd;
}

/** A number for a human, or an em dash when the value was never measured. */
export function formatEvidenceNumber(value, decimals = DECIMALS) {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(decimals);
}

/**
 * G1 — is OHLCV volume denominated in USD?
 *
 * Both sides of the comparison are supplied by the caller, so this function
 * cannot accidentally compare the partial newest candle: picking the complete
 * one is the probe's job, and it is asserted in the probe's own tests.
 */
export function verdictG1(reading) {
  const { ratio, tokenAlternative: alternative } = reading;
  const insideWindow =
    ratio !== null && ratio >= THRESHOLDS.g1RatioMin && ratio <= THRESHOLDS.g1RatioMax;

  const evidence =
    ratio === null
      ? "no complete candle to compare"
      : `ratio ${formatEvidenceNumber(ratio)} inside ${THRESHOLDS.g1RatioMin}–` +
        `${THRESHOLDS.g1RatioMax}; token-denominated alternative ` +
        `${formatEvidenceNumber(alternative)}`;

  return { id: "G1", pass: insideWindow, evidence };
}

/**
 * G2 — is `pool_fee_percentage` populated?
 *
 * A sample smaller than the published size cannot pass, even if every pool in it
 * happened to be non-null. Three pools all carrying a fee is not evidence that
 * half of Solana does.
 */
export function verdictG2(sample) {
  const { nonNull, total, dexes } = sample;
  const largeEnough = total >= THRESHOLDS.g2SampleSize;
  const share = total > 0 ? nonNull / total : 0;
  const pass = largeEnough && share >= THRESHOLDS.g2MinShare;

  const evidence = largeEnough
    ? `${nonNull} of ${total} non-null across ${dexes} DEXes`
    : `only ${total} pools sampled, ${THRESHOLDS.g2SampleSize} required`;

  return { id: "G2", pass, evidence };
}

/**
 * G3 — how deep is OHLCV history?
 *
 * `depths` is one entry per measured pool. A pool that could not be paged at all
 * arrives with `candles: 0`, which is a measurement; a pool that was never
 * attempted is simply absent, which is why the count of measured pools is
 * reported alongside the verdict.
 *
 * `poolsScanned` is optional and only widens the evidence string. It is the
 * difference between "best depth 218" and "best depth 218 across 4 measured of 40
 * scanned", and a reader comparing this run to the 240-pool manual scan needs it
 * to understand why the two maxima differ without concluding either is wrong.
 */
export function verdictG3(depths, poolsScanned = null) {
  const qualifying = depths.filter((entry) => entry.candles >= THRESHOLDS.g3MinDepthDays);
  const best = depths.reduce((maximum, entry) => Math.max(maximum, entry.candles), 0);
  const pass = qualifying.length >= THRESHOLDS.g3MinPools;

  const scope =
    poolsScanned === null
      ? ""
      : ` across ${depths.length} measured of ${poolsScanned} scanned`;

  const evidence =
    `best depth ${best} candles${scope}; ${qualifying.length} of ${THRESHOLDS.g3MinPools} ` +
    `required pools reach ${THRESHOLDS.g3MinDepthDays}`;

  return { id: "G3", pass, evidence };
}

/**
 * G4 — do tokenized-stock pools exist with usable liquidity and depth?
 *
 * Both conditions must hold. A deep pool with $200 of liquidity cannot be
 * entered, and a liquid pool with eleven candles cannot be simulated.
 */
export function verdictG4(pools) {
  const qualifying = pools.filter(
    (pool) => pool.reserveUsd > THRESHOLDS.g4MinTvlUsd && pool.candles >= THRESHOLDS.g4MinCandles,
  );
  const pass = qualifying.length >= THRESHOLDS.g4MinPools;

  const evidence =
    `${qualifying.length} of ${pools.length} measured pools have TVL > ` +
    `$${THRESHOLDS.g4MinTvlUsd.toLocaleString("en-US")} and ≥ ` +
    `${THRESHOLDS.g4MinCandles} candles`;

  return { id: "G4", pass, evidence };
}

/**
 * G5 — does `trades/range` return usable trades?
 *
 * "Usable" means both fields are present: a trade with a volume but no timestamp
 * cannot be placed in the window, and one with a timestamp but no volume cannot
 * be compared to a fee estimate.
 */
export function verdictG5(reading) {
  const { usable, total } = reading;
  const pass = usable >= THRESHOLDS.g5MinTrades;

  return {
    id: "G5",
    pass,
    evidence: `${usable} of ${total} trades carry a USD volume and a timestamp`,
  };
}

/** Rolls the five verdicts into the counts the script prints and exits on. */
export function summarise(verdicts) {
  const passed = verdicts.filter((verdict) => verdict.pass).length;
  return {
    passed,
    failed: verdicts.length - passed,
    allPassed: passed === verdicts.length && verdicts.length === 5,
  };
}
