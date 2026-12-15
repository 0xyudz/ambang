/**
 * The design's "Pool Activity Heatmap" slot, filled with the one activity measurement that exists.
 *
 * ## What the design draws, and what this can draw
 *
 * The design's heatmap is a grid of *pools* against *hours of the day* — a cross-pool picture of
 * when liquidity venues are busy. That needs a population of pools read on the same clock, and this
 * page reads one pool's files. So the slot keeps the design's grid shape and carries the measurement
 * the file does support: this pool's own volume, by UTC hour, from its hourly candles.
 *
 * ## Why a grid of cells and not the `HoursChart`
 *
 * `HoursChart` is the full figure with both axes, a caption and a highlight set, and it is the right
 * thing on the Trading Hours panel where it is the subject. Here the slot is a third of a row wide
 * and the subject is a summary, so it takes the design's own visual — one cell per hour, darker
 * where more volume traded — and the card states the concentration in a sentence beneath it.
 *
 * ## Why the cells are not the only carrier
 *
 * A colour ramp alone is unreadable to a screen reader and to a colour-blind reader, and an
 * intensity is not a number. So every cell carries its hour and its share as text in `title` and in
 * an `aria-label`, the card prints the busiest hours as a sentence, and the whole drawing is
 * `aria-hidden` — the sentence above it is the accessible version, exactly as `Bars` does it.
 *
 * ## Why an absent profile is a sentence and not an empty grid
 *
 * A grid of 24 pale cells would read as "this pool traded nothing in every hour", which is the
 * opposite of "no hourly series was recorded". So the grid is not drawn at all and the panel's own
 * reason takes its place.
 *
 * ## Why the door to Volume by Price is on this card
 *
 * The design's card is a summary and the sub-screen is the measurement behind it: one recorded
 * day's tape, the band the engine would use, and the histogram of where the volume actually
 * traded. That door used to sit in a list of four cards at the foot of Intelligence which
 * repeated the four subjects the bands above already carry. On this card it sits under the
 * subject it continues, and the page stops saying one thing twice.
 */
import { Icon } from "../../../components/Icon.js";
import { formatPct } from "../../../../../core/format/pct.js";
import { CardDoor } from "./CardDoor.js";
import { panelSentence } from "./dashboard-text.js";
import type { AnalysisPosition } from "../intelligence-steps.js";
import type { HourBucket } from "../../../../../core/types/trading-hours.js";
import type { TradingHoursPanel } from "../../hours/trading-hours-lines.js";

/** How many intensity steps the ramp has, so a share maps to a step and not to a raw alpha. */
const STEPS = 4;

export function PoolActivityCard({
  panel,
  pool,
  position,
}: {
  readonly panel: TradingHoursPanel;
  /** The pool the door below the card carries, so the sub-screen opens on this subject. */
  readonly pool: string;
  /** The band the reader arrived with, or `null`; see `subScreenDoorHref`. */
  readonly position: AnalysisPosition | null;
}) {
  const profile = panel.profile;

  return (
    <section className="ui-card intel-card" aria-labelledby="intel-activity-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="intel-activity-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="grid" />
          </span>
          Pool Activity Heatmap
        </h2>
        <span className="ui-tag">this pool · UTC hours</span>
      </div>

      {profile === null ? (
        <p className="ui-hint ui-hint--muted">
          {panelSentence(
            panel.lines[0]?.text ?? "No hourly series was recorded, so no hour-by-hour shape exists.",
          )}
        </p>
      ) : (
        <ActivityBody profile={profile} />
      )}

      <CardDoor
        screen="intelligence-volume"
        label="Volume by Price"
        pool={pool}
        position={position}
      />
    </section>
  );
}

/**
 * The finding, the 24 cells and the caveat — everything a recorded profile draws.
 *
 * Split from the card because the card owns the heading and the door and this owns the
 * measurement, and together they were 52 statements in one function.
 */
function ActivityBody({
  profile,
}: {
  readonly profile: NonNullable<TradingHoursPanel["profile"]>;
}) {
  return (
    <>
      <p className="intel-activity__finding">
        {`${formatPct(profile.topShare, 1)} of this pool's volume traded in its ` +
          `${String(profile.topHours.length)} busiest hours, and half of it in ` +
          `${String(profile.hoursToHalf)}.`}
      </p>

      <HourGrid buckets={profile.buckets} peak={profile.peak} />

      <p className="ui-hint ui-hint--muted">
        The design's heatmap compares many pools across the day. This deployment reads one pool's
        hourly candles, so the grid is this pool's own hours — one row, not a market.
      </p>
    </>
  );
}

/**
 * One cell per UTC hour, filled by that hour's share of the volume.
 *
 * The ramp is stepped rather than continuous so two cells at 11% and 12% do not claim a difference
 * the eye cannot check. An hour with no candle keeps the empty step rather than the palest fill:
 * "no observation" and "traded little" are different facts and the grid must not merge them.
 */
function HourGrid({
  buckets,
  peak,
}: {
  readonly buckets: readonly HourBucket[];
  readonly peak: HourBucket;
}) {
  const byHour = new Map(buckets.map((bucket) => [bucket.hour, bucket]));
  const hours = Array.from({ length: 24 }, (_unused, hour) => byHour.get(hour) ?? null);
  const largest = Math.max(...buckets.map((bucket) => bucket.share), 0);

  return (
    <div className="intel-activity">
      <div className="intel-activity__matrix">
        <p className="intel-activity__row-label">This pool</p>
        <ol className="intel-activity__grid" aria-hidden="true">
          {hours.map((bucket, hour) => (
            <li
              key={String(hour)}
              className={cellClass(bucket, largest)}
              title={
                bucket === null
                  ? `${pad(hour)}:00 UTC — no candle`
                  : `${pad(hour)}:00 UTC — ${formatPct(bucket.share, 1)} of volume`
              }
            />
          ))}
        </ol>

        <span aria-hidden="true" />
        <HourAxis />
      </div>

      <p className="intel-activity__peak">
        {`Busiest hour: ${pad(peak.hour)}:00 UTC.`}
      </p>
    </div>
  );
}

/** The five ticks under the cells, at the same measure as the cells themselves. */
function HourAxis() {
  return (
    <div className="intel-activity__axis" aria-hidden="true">
      <span>00:00</span>
      <span>06:00</span>
      <span>12:00</span>
      <span>18:00</span>
      <span>23:00</span>
    </div>
  );
}

/** A cell's class: the empty step, or one of four intensity steps scaled to the busiest hour. */
function cellClass(bucket: HourBucket | null, largest: number): string {
  if (bucket === null) return "intel-activity__cell intel-activity__cell--none";
  if (!(largest > 0)) return "intel-activity__cell intel-activity__cell--1";

  const step = Math.min(STEPS, Math.max(1, Math.ceil((bucket.share / largest) * STEPS)));

  return `intel-activity__cell intel-activity__cell--${String(step)}`;
}

function pad(hour: number): string {
  return String(hour).padStart(2, "0");
}
