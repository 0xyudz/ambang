import type { Candle } from "./candle.js";
import type { PoolMeta } from "./pool-meta.js";
import type { EngineConfig, SimParams } from "./sim-params.js";

/**
 * Everything one simulation needs, and nothing it does not.
 *
 * This is the whole I/O surface of `core/engine/`. If a value is not here, the
 * engine cannot legitimately know it. That is the point: `now` is injected
 * rather than read, `resultId` is passed in rather than generated, and the
 * candle series is handed over rather than fetched. A pure function with a
 * closed input set is one you can re-run years later and get the same answer.
 *
 * `SimulateOutput`, `DailyRow` and `Summary` also belong in this file, and are
 * added in session 13 when the engine that produces them exists. Declaring
 * their shapes now would mean inventing `FeeBand`, `ModelChoice` and
 * `HealthResult` before the modules that own them, and two competing
 * definitions of the same type is a worse problem than a later edit.
 */
export type SimulateInput = {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: EngineConfig;
  /** ISO8601. Injected so the engine never reads the clock. */
  readonly now: string;
  /** Injected so the engine never generates an ID. */
  readonly resultId: string;
};
