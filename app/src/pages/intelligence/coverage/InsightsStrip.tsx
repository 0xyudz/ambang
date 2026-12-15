/**
 * The "Key Insights" strip: three findings across one card, as the design draws them.
 *
 * ## Why one card with three columns and not three cards
 *
 * The design puts the three findings in one bordered strip with a rule between them, because they
 * are three readings of one file rather than three independent panels. Three separate cards would
 * put three borders where the design has one, and the KPI row above already owns that shape — a
 * reader would then be looking at eight boxes in two rows and have no way to tell which row is the
 * summary.
 *
 * ## Why the icon discs are neutral
 *
 * `--accent-wash` is a positive tint, and two of these findings are absences ("3 of 4 recorded",
 * "41 hours missing"). Painting every disc green would say the file is fine before the sentence
 * has been read. The discs are `--surface-raised` with forest ink, which is the same treatment the
 * product gives a neutral metadata mark.
 */
import { Icon } from "../../../components/Icon.js";
import type { Insight } from "./coverage-insights.js";

export function InsightsStrip({ insights }: { readonly insights: readonly Insight[] }) {
  if (insights.length === 0) return null;

  return (
    <section className="ui-card cov-insights" aria-labelledby="cov-insights-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="cov-insights-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="bulb" />
          </span>
          Key Insights
        </h2>
      </div>

      <ul className="cov-insights__list">
        {insights.map((insight) => (
          <li key={insight.key} className="cov-insight">
            <span className="cov-insight__icon" aria-hidden="true">
              <Icon name={insight.icon} />
            </span>
            <span className="cov-insight__body">
              <span className="cov-insight__title">{insight.title}</span>
              <span className="cov-insight__text">{insight.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
