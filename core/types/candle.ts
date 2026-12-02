/**
 * One OHLCV row, as a fixed 6-tuple.
 *
 * A tuple rather than an object because the API returns rows as arrays and the
 * order is part of the contract:
 *
 *   [timestamp, open, high, low, close, volumeUsd]
 *
 * Read the positions by destructuring (`const [ts, , high, low] = candle`)
 * rather than by index constants. This file holds types only: `check-arch.mjs`
 * exempts `core/types/` from the test requirement on the grounds that `tsc`
 * is enough to verify a type declaration. Exported constants would be values
 * hiding inside that exemption, which is untested code wearing a type's
 * clothes.
 *
 * `volumeUsd` is USD-denominated. Verified live against `volume_usd.h24`
 * before any engine code was written; see docs/gates.md (G1).
 *
 * `timestamp` is Unix seconds, UTC, at the start of the bucket.
 */
export type Candle = readonly [number, number, number, number, number, number];
