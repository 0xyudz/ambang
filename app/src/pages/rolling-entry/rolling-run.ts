/**
 * One rolling run, from a snapshot to a distribution, as a value.
 *
 * ## Why this is a function and not a hook
 *
 * It is the whole computation the rolling screen exists to show, and it can be
 * tested by calling it — which is the only way to prove the screen is reporting the
 * distribution the engine produced rather than a number assembled in a component.
 * The hook around it adds nothing but a `useMemo`.
 *
 * ## Why the readiness check comes first
 *
 * `enumerateEntryDates` refuses fewer than `minEntryDates` windows by throwing, and
 * a throw on a render path unmounts the page. So the count is taken with a zero
 * floor and the comparison against the minimum happens in `rollingReadiness`, which
 * returns a sentence instead. A reader with a nine-day snapshot gets "this leaves 9
 * entry dates and a distribution needs at least 10", not a blank screen.
 *
 * ## Why `now` and `resultId` are fixed
 *
 * The rolling run is deterministic: every entry is simulated from candles, and
 * neither the clock nor an id reaches a number. They are constants rather than
 * injected values because `core/` is forbidden from reading a clock, and a
 * distribution that changed with the clock would be one nobody could re-derive.
 */
import { computeOutcomes } from "../../../../core/engine/rolling/outcomes.js";
import { summarizeOutcomes } from "../../../../core/engine/rolling/percentiles.js";
import { gateRefusal } from "../../../../core/engine/gate/require-run.js";
import { rollingReadiness } from "../../../../core/format/rolling-readiness.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Distribution } from "../../../../core/engine/rolling/percentiles.js";
import type { EntryFailure, EntryOutcome } from "../../../../core/engine/rolling/outcomes.js";

const FIXED_NOW = "1970-01-01T00:00:00.000Z";
const FIXED_RESULT_ID = "rolling";

export type RollingRun =
  | { readonly ok: false; readonly reason: string }
  | {
      readonly ok: true;
      readonly horizonDays: number;
      readonly outcomes: readonly EntryOutcome[];
      readonly failures: readonly EntryFailure[];
      readonly distribution: Distribution;
    };

export function rollingRun(input: {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: AmbangConfig;
  /** The gate this distribution may be built behind. Required; see `RollingCard`. */
  readonly gate: RunGate;
}): RollingRun {
  // The authorization is checked before the readiness check, so a pool nobody
  // classified is refused for *that* reason rather than for a short series. The
  // refusal reuses this type's existing `{ ok: false, reason }` shape, which is the
  // shape `rollingReadiness` already returns.
  const refusal = gateRefusal(input.gate);
  if (refusal !== null) return { ok: false, reason: gateSentence(refusal.rule, refusal.reason) };

  const horizonDays = input.config.rolling.horizonDays;
  const readiness = rollingReadiness(
    input.candles,
    horizonDays,
    input.config.rolling.minEntryDates,
  );
  if (!readiness.ok) return readiness;

  const { outcomes, failures } = computeOutcomes(
    {
      pool: input.pool,
      candles: input.candles,
      params: input.params,
      config: input.config,
      now: FIXED_NOW,
      resultId: FIXED_RESULT_ID,
    },
    readiness.entryDates,
    horizonDays,
    input.gate,
  );

  return {
    ok: true,
    horizonDays,
    outcomes,
    failures,
    distribution: summarizeOutcomes(outcomes, failures.length),
  };
}

/**
 * The refusal, as one sentence naming the rule.
 *
 * The reason alone would read as a policy statement with no provenance; the rule id is
 * what makes it traceable to Phase 3.12's table, and the two together are what a reader
 * needs to act. This is the same wording the result page shows, so the two screens
 * cannot describe one refusal two ways.
 */
function gateSentence(rule: string, reason: string): string {
  return `This pool is not authorized to be simulated: ${reason} (rule ${rule}).`;
}
