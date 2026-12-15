/**
 * The two Data Coverage panels this build has no method or no recording for.
 *
 * ## Why the confidence score is one of them
 *
 * The mockup prints a confidence score in the largest type on the page, and its ring beside it is
 * a coverage percentage. A score is a method: a defined denominator, a set of cases it has been
 * checked against, and a statement of what a high value would mean. Ambang has none, and the
 * largest type on a page is the worst place to invent one — so the panel keeps the design's slot
 * and says so, beside the ring that counts files instead.
 *
 * ## Why there are two and not four
 *
 * The previous version of this screen carried four `Unavailable` panels stacked in one column:
 * a confidence score, a source reliability ranking, a coverage trend and a provider uptime figure.
 * The first is still absent and still gets a slot. The other three are now either *filled* or
 * *implied*:
 *
 *   - the coverage trend is drawn from the hourly series (`TrendCard`), because rows per day is a
 *     real measurement even though a coverage score is not;
 *   - the source table prints the file's own provenance, so a "reliability ranking" would be a
 *     second interpretation of the same four rows;
 *   - provider uptime is refused in the source card's closing sentence, which says there is no
 *     request log to derive it from — a sentence in the place the column would have been, rather
 *     than a whole dashed card for one absent number.
 *
 * Nothing was deleted: each of those three facts is still on the page, in the panel it belongs to.
 *
 * ## Why each `kind` is stated rather than one generic apology
 *
 * A missing method, a missing field and a missing recording are three different facts about three
 * different layers, and a reader deciding what to do next needs to know which they hit: one is
 * fixed by writing code, one by a different provider, one by running a recorder.
 */
import { Icon } from "../../../components/Icon.js";
import type { ReactNode } from "react";
import type { UnavailableKind } from "../../../components/Unavailable.js";

export type UnbuiltPanel = {
  readonly title: string;
  readonly icon: ReactNode;
  readonly kind: UnavailableKind;
  readonly reason: string;
};

/**
 * The confidence panel, which keeps the design's slot in the second band.
 *
 * Its reason names the four counts that *do* exist, so the card is a door rather than a wall: a
 * reader who wanted a number is told which numbers this deployment actually measured.
 */
export const CONFIDENCE_GAP: UnbuiltPanel = {
  title: "Confidence Breakdown",
  icon: <Icon name="shield" />,
  kind: "no-method",
  reason:
    "A confidence score needs a defined denominator, a set of cases it has been checked against " +
    "and a statement of what a high value would mean. Ambang has none. The ring beside this band " +
    "counts committed files, and the table beside this card lists the requests that produced them " +
    "— those are the measurements that exist.",
};

/**
 * The four gaps the previous screen listed, kept as data.
 *
 * Only `CONFIDENCE_GAP` is rendered as its own card now; the other three are answered inside the
 * panels they belong to. The list stays exported because the coverage tests assert that every gap
 * still has a visible sentence somewhere on the page, and a table of four is easier to check than
 * three prose paragraphs in three files.
 */
export const COVERAGE_UNBUILT: readonly UnbuiltPanel[] = [
  CONFIDENCE_GAP,
  {
    title: "Source reliability ranking",
    icon: <Icon name="scale" />,
    kind: "no-method",
    reason:
      "Ranking sources would need each one measured against a known-correct answer on the same " +
      "question. Ambang has one provider for candles and one RPC for trades, so there is no pair " +
      "to compare and no ranking to state.",
  },
  {
    title: "Coverage over time",
    icon: <Icon name="chart" />,
    kind: "no-data",
    reason:
      "A coverage trend needs a history of coverage measurements. The catalogue holds one row " +
      "per committed file, each describing only itself, so a line drawn through them would be a " +
      "line through snapshots of different pools at different depths — not a trend of this " +
      "pool's coverage.",
  },
  {
    title: "Provider uptime",
    icon: <Icon name="building" />,
    kind: "no-data",
    reason:
      "Uptime needs a record of every request and its outcome. This deployment keeps no request " +
      "log it can read from the browser, and a success rate derived from the files that " +
      "happened to be written would count only the successes.",
  },
];
