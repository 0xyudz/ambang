/**
 * The rolling card: the distribution, the five numbers, and the sentences around
 * them.
 *
 * ## Why the run happens in a `useMemo` and not in an effect
 *
 * It is pure arithmetic over a committed snapshot: same input, same output, no I/O
 * and no clock. An effect would add a render pass where the screen says "loading"
 * for a computation that finished in 50 ms, and the numbers would arrive after the
 * first paint — which is the entrance animation the brief forbids, in a different
 * costume.
 *
 * ## Why the card requires a gate and does not read one itself
 *
 * `rollingRun` asks the engine to run the position on every entry date, so the card
 * cannot render a distribution without an authorization. The gate is a **required
 * prop** rather than something the card computes, because the card has no business
 * deciding what `asOf` is or which params to compare — that decision belongs to the
 * page, which reads it from `useRunGate` at the application boundary. A card that
 * defaulted the gate would be a card that could be rendered unauthorised, and a
 * default is exactly how that happens by accident.
 *
 * ## Why the readiness refusal is a first-class rendering
 *
 * `rollingRun` returns `{ ok: false, reason }` when the snapshot cannot support the
 * minimum number of entry dates, and the reason names the depth, the horizon, the
 * resulting count and the floor. That is not an error state: it is the honest
 * answer to a question this snapshot cannot answer, and it renders as a paragraph
 * rather than as a blank screen or a red alert.
 *
 * A refused gate arrives through the same `{ ok: false, reason }` path, so an
 * unauthorised pool and a too-short series are drawn by one component. That is
 * deliberate: both are "this screen cannot answer", and neither may leave a table of
 * numbers on screen that a reader could mistake for a measurement.
 */
import { useMemo } from "react";

import { RollingHistogram } from "./RollingHistogram.js";
import { RollingStats } from "./RollingStats.js";
import { rollingFinding } from "../../../../core/format/rolling-claim.js";
import { rollingRun } from "./rolling-run.js";
import { rollingStats, sampleSentence, sizeNote } from "./rolling-stats.js";
import { ROLLING_DISCLAIMER, ROLLING_SCOPE } from "./rolling-disclosure.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { RollingFinding } from "../../../../core/format/rolling-claim.js";

export function RollingCard({
  pool,
  candles,
  params,
  config,
  gate,
}: {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: AmbangConfig;
  /** The authorization to run this position on this pool. Required, never defaulted. */
  readonly gate: RunGate;
}) {
  const run = useMemo(
    () => rollingRun({ pool, candles, params, config, gate }),
    [pool, candles, params, config, gate],
  );

  if (!run.ok) return <Unavailable reason={run.reason} />;

  return (
    <section className="rolling">
      <FindingLines finding={rollingFinding({ outcomes: run.outcomes, failures: run.failures })} />
      <RollingStats stats={rollingStats(run.distribution)} />
      <RollingHistogram
        outcomes={run.outcomes}
        distribution={run.distribution}
        sizeUsd={params.size}
      />
      <p className="rolling__sample">{sampleSentence(run.distribution)}</p>
      <p className="rolling__sample">{sizeNote(params.size)}</p>
      <p className="rolling__disclosure">{ROLLING_DISCLAIMER}</p>
      <p className="rolling__disclosure">{ROLLING_SCOPE}</p>
    </section>
  );
}

/**
 * The computed sentences, each its own paragraph.
 *
 * Run together they read as one caption and a reader skims past the one that
 * matters — on this screen, that is usually the all-negative case, which is why it
 * gets its own class and its own line rather than being appended to the win count.
 */
function FindingLines({ finding }: { readonly finding: RollingFinding }) {
  return (
    <div className="rolling__findings">
      {finding.wins === null ? null : <p className="rolling__finding">{finding.wins}</p>}
      <p className="rolling__finding">{finding.failures}</p>
      {finding.allNegative === null ? null : (
        <p className="rolling__finding rolling__finding--negative">{finding.allNegative}</p>
      )}
    </div>
  );
}

/**
 * The refusal, which names four numbers a reader could act on.
 *
 * Rendered as a paragraph, not as an error: nothing failed. The snapshot is simply
 * too short to answer this question, and saying so is the answer.
 *
 * ## Why the second sentence no longer sends the reader to `config/config.json`
 *
 * It said "shorten the rolling horizon in `config/config.json`". The reader of this page is in a
 * browser: they have no checkout, the horizon is bundled into the build from the shipped config,
 * and there is no control on any screen that changes it. So the sentence named an action nobody
 * reading it could take, and it did so in place of the one action that is actually available —
 * choosing a pool whose recording is deeper. The config is still where the horizon lives, and
 * that is a fact about the deployment; it is stated as one, not offered as a fix.
 */
function Unavailable({ reason }: { readonly reason: string }) {
  return (
    <section className="rolling">
      <p className="state rolling__unavailable">{reason}</p>
      <p className="state">
        <a href="#/discover">Pick a pool</a> whose recording is deeper. The rolling horizon is
        fixed by this deployment&apos;s configuration and is not adjustable from the browser.
      </p>
      <p className="rolling__disclosure">{ROLLING_DISCLAIMER}</p>
    </section>
  );
}
