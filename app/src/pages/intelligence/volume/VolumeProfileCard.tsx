/**
 * The Volume by Price profile card: the chart, or the sentence that replaces it.
 *
 * ## Why this is a module and not three components in the page
 *
 * The page has to branch on four tape states before it can draw anything, and each branch is a
 * different sentence about the evidence rather than a different screen. Holding them beside the
 * page's own loading, failure and no-pool branches put nine paths in one file, over the line
 * budget — and the two sets of branches answer different questions: "is there a snapshot" and
 * "is there a tape for its newest day".
 *
 * ## Why the card renders in every state
 *
 * A vanished chart would read as "the day traded nothing", which is the one thing an absent
 * recording does not say. So the card keeps its slot and its heading, and the body says which
 * of the several reasons applies — no recording, an unreadable recording, or no day to ask
 * about.
 */
import { Icon } from "../../../components/Icon.js";
import { VolumeChart } from "./VolumeChart.js";
import { volumePlot } from "./volume-bars.js";
import type { Bounds } from "../../../../../core/engine/range/bounds.js";
import type { Tape } from "../../../../../core/types/tape.js";
import type { TapeState } from "./useTape.js";

export function ProfileCard({
  tape,
  band,
  day,
}: {
  readonly tape: TapeState;
  readonly band: Bounds | null;
  readonly day: string | null;
}) {
  return (
    <section className="ui-card" aria-labelledby="volume-profile-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="volume-profile-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          Volume traded by price
        </h2>
        <span className="ui-tag">{day ?? "No day"}</span>
      </div>

      {day === null ? (
        <p className="ui-hint ui-hint--muted">
          This snapshot records no daily candle, so there is no day to look for a recording of.
        </p>
      ) : (
        <ProfileBody tape={tape} band={band} day={day} />
      )}
    </section>
  );
}

/** The chart and its caption, once the day is known. */
function ProfileBody({
  tape,
  band,
  day,
}: {
  readonly tape: TapeState;
  readonly band: Bounds | null;
  readonly day: string;
}) {
  if (tape.status === "loading") {
    return <p className="ui-hint ui-hint--muted">Reading the recorded trades for {day}…</p>;
  }
  if (tape.status === "error") {
    return (
      <p className="ui-hint ui-hint--muted">
        The recording for {day} could not be read: {tape.message}
      </p>
    );
  }
  if (tape.status === "absent") return <AbsentTape day={day} />;

  return <TapeProfile tape={tape.tape} band={band} />;
}

/** The drawing itself, plus the sentence that says what it groups and what it cannot see. */
function TapeProfile({ tape, band }: { readonly tape: Tape; readonly band: Bounds | null }) {
  const plot = volumePlot(tape.histogram);

  if (plot.bins.length === 0) {
    return (
      <p className="ui-hint ui-hint--muted">
        This recording kept no price buckets, so there is no distribution to draw.
      </p>
    );
  }

  return (
    <>
      <VolumeChart plot={plot} band={band} summary={chartSummary(tape, plot.bucketCount)} />
      <p className="ui-hint ui-hint--muted">{chartNote(tape)}</p>
    </>
  );
}

/**
 * No recording for the day: what it means, and the command that would produce one.
 *
 * The distinction is the whole paragraph. "No tape" is not "nothing traded" — the day's candle
 * records a volume this screen has no way to distribute across price, and a reader who read the
 * empty card as an empty day would conclude the opposite of what is true.
 */
function AbsentTape({ day }: { readonly day: string }) {
  return (
    <>
      <p className="ui-hint">
        No trade recording exists for {day}. That is an absence of a recording, not a day on
        which nothing traded: the day's candle records a volume this screen has no way to
        distribute across price.
      </p>
      <p className="ui-hint ui-hint--muted">
        A recording costs hundreds of API pages for a busy day, so tapes are taken one day per
        pool by hand. Run <code>npm run tape -- &lt;pool&gt;</code> to record one.
      </p>
    </>
  );
}

/**
 * The chart's one-sentence description.
 *
 * It names the day, the bucket count and the completeness, because a reader who cannot see the
 * drawing still has to know whether the shape it describes is the whole day or a prefix of it.
 */
function chartSummary(tape: Tape, bucketCount: number): string {
  const bound = tape.complete ? "" : "at least ";

  return (
    `Volume traded by price on ${tape.date}: ${bound}${String(tape.trades)} recorded trades, ` +
    `grouped from ${String(bucketCount)} price buckets.`
  );
}

/** What the bars are, and the one reading they refuse. */
function chartNote(tape: Tape): string {
  const completeness = tape.complete
    ? "is complete"
    : "is a prefix of the day, so every bar is a floor";

  return (
    "Each bar sums consecutive buckets from the recording, so no bucket is split and no shape " +
    `is fitted. The recording ${completeness}. Bars show where volume traded, which is not a ` +
    "forecast of where price will go."
  );
}
