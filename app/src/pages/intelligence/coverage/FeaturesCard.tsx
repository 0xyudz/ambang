/**
 * "Coverage by Feature": each recording, with the length of the bar it can honestly carry.
 *
 * ## Why two of the four rows draw no bar
 *
 * The design gives every row a full track and a percentage. Two of these four rows have no
 * denominator: an exit scan stops at its page limit, so its routes are a floor, and a basis scan
 * records the quotes one wrapper returned, which is a set rather than a share. Drawing those as
 * full bars would say "this is 100% covered", which is a claim nobody made. They therefore print
 * the word that says why and draw an empty track — the same statement `Bars` makes for a row with
 * no share, and the same rule the product applies everywhere.
 *
 * ## Why only the rows without a denominator carry a sentence
 *
 * The design's rows are one line each: a label, a track, a figure. A sentence under every row made
 * each one 60px and the card 418px against the design's 222px. The two series rows need no
 * sentence — the track's own length and the `163 / 165` figure are the whole fact, and the note
 * beneath the list says what a full track means. The two scan rows *do* need one, because "no
 * denominator" is a claim about what the product cannot measure, and that reason may never live
 * only in a `title`. So exactly those rows print theirs, beneath the list, naming the row.
 */
import { Icon } from "../../../components/Icon.js";
import type { FeatureFill } from "./coverage-facts.js";

export function FeaturesCard({ fills }: { readonly fills: readonly FeatureFill[] }) {
  const unbounded = fills.filter((fill) => fill.pct === null);

  return (
    <section className="ui-card cov-card" aria-labelledby="cov-features-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="cov-features-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="grid" />
          </span>
          Coverage by Feature
        </h2>
        <span className="ui-tag">rows against span</span>
      </div>

      <ul className="cov-features">
        {fills.map((fill) => (
          <FeatureRow key={fill.key} fill={fill} />
        ))}
      </ul>

      {unbounded.length === 0 ? null : <FeatureNotes fills={unbounded} />}

      <p className="ui-hint ui-hint--muted">
        A full track means every bucket between the file's own first and newest candle carries a
        row — completeness of one recording, never a share of a market.
      </p>
    </section>
  );
}

/**
 * One recording: label and figure on one line, its track beneath.
 *
 * `Bars` puts a label, a track and a figure on one line, which is right in a card 430px wide. This
 * card is 337px, and three columns left the label 90px — `Hourly history (hours)` truncated to
 * `Hourly history (h…`. Two lines keep the label unabbreviated, and the track keeps `Bars`'s 6px
 * fill on `--chart-bar` so a reader moving from Market Concentration sees the same bar.
 *
 * A row with no denominator keeps its track drawn and empty. An empty track says "no fraction"
 * where a missing row would say "not part of the set".
 */
function FeatureRow({ fill }: { readonly fill: FeatureFill }) {
  const track = fill.pct === null ? "cov-feature__track cov-feature__track--none" : "cov-feature__track";

  return (
    <li className="cov-feature">
      <span className="cov-feature__label">
        {fill.label}
        <span className="cov-feature__value num">{fill.value}</span>
      </span>
      <span className={track} aria-hidden="true">
        <span className="cov-feature__fill" style={{ width: `${String(fill.pct ?? 0)}%` }} />
      </span>
    </li>
  );
}

/** Why a row has no bar: stated for the two rows that have no denominator, in their own words. */
function FeatureNotes({ fills }: { readonly fills: readonly FeatureFill[] }) {
  return (
    <ul className="cov-features__notes">
      {fills.map((fill) => (
        <li key={fill.key} className="cov-features__note">
          <span className="cov-features__note-label">{fill.label}</span> {fill.note}
        </li>
      ))}
    </ul>
  );
}
