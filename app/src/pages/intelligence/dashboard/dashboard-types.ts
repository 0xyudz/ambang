/**
 * The shapes the Intelligence dashboard is built from.
 *
 * ## Why the dashboard has its own data types and not the panels' view types
 *
 * A panel view is written to be read top to bottom: a heading, a lede, three sentences and a
 * table. A dashboard card is read at a glance: one figure, one sentence about it, one caveat, and
 * a way into the evidence. Those are different readings of the same measurement, so the card's
 * content is derived once, in `dashboard-cards.ts`, from the panel the Advanced view renders —
 * never re-computed from the raw scan. The rule this file exists to keep is that the number on a
 * card and the number in the table are the same object, formatted twice.
 *
 * ## Why `available` is separate from `value`
 *
 * A card that could not be measured must not render `0`, `0%` or an empty bar: all three read as
 * a measurement of nothing, which is the one thing this product may not print. So availability is
 * its own field, the value is a dash when it is false, and `availability` always carries the
 * reason — the classifier's own sentence where one exists.
 */
import type { Bar } from "../../../components/Bars.js";

/** One row of a distribution: a venue's share, or a wrapper's spread. */
export type DashboardBar = Bar;

/**
 * How a card's value is set.
 *
 * ## The rule
 *
 * `figure` is a number — `71.3%`, `$2.8 M`, `10.55x`, `1000`, or a `—` standing where a number
 * would be. `status` is everything else: a state word (`Recorded`, `Measured`, `Unresolved`), a
 * name (`meteora`), or a phrase (`163 days of daily candles`).
 *
 * ## Why the two cannot share one size
 *
 * The value is set at display size because it is usually one short measurement, and that size is
 * what makes a dashboard scannable: the eye finds `71.3%` without reading the card. The design
 * system agrees and says so — *"Let numbers become display elements in calculators and pricing
 * rows"* — and a number is exactly what the display step is for.
 *
 * A word set at that size is not scannable, it is loud, and it does not compare. Measured at
 * 1440px, the coverage section printed `163 days of daily candles` at 40px across three lines in a
 * 279px card, and three cards reading `Recorded` at 40px shouted a fact that fits in a chip —
 * while the two real measurements in the overview, `$2.8 M` and `0.30%`, competed with them for
 * attention and lost.
 *
 * ## Why this is about type and not about importance
 *
 * Sizing by length would make two cards in one row disagree about how loud they are for a reason
 * the reader cannot see, and sizing by "importance" would be a judgement per card that no reviewer
 * could check. Whether the value is a number is a property of the value itself, so a reader can
 * see why one card is set differently from its neighbour. The status size is a headline still —
 * `--text-lg`, the product's subheading step — so a card whose answer is a word is not demoted to
 * a caption.
 */
export type ValueKind = "figure" | "status";

/** One card: what is measured, what was recorded, what it means, and how far it can be trusted. */
export type DashboardCard = {
  readonly key: string;
  /** What is being measured, as a heading. */
  readonly title: string;
  /** The recorded result, formatted. A dash when `available` is false. */
  readonly value: string;
  /** How the value is set. Defaults to `figure` when a card does not say. */
  readonly valueKind?: ValueKind;
  /** The unit or qualifier under the figure, or `null` when the value speaks for itself. */
  readonly valueNote: string | null;
  /** A concise interpretation of the figure. */
  readonly interpretation: string;
  /** Availability or limitation, always present. This is never omitted. */
  readonly availability: string;
  readonly available: boolean;
  readonly bars: readonly DashboardBar[];
  /**
   * The panel whose evidence this card summarises, or `null` when there is none to open.
   *
   * The affordance switches the page to Advanced and moves focus to that panel, which is why the
   * id is a panel id rather than a URL: the dashboard does not own a second route into evidence
   * that already has a home on this page.
   */
  readonly detailId: DashboardDetailId | null;
};

/** The eight panels, by the id the Advanced view addresses them with. */
export type DashboardDetailId =
  | "exit"
  | "basis"
  | "hours"
  | "coverage"
  | "resolution"
  | "venues"
  | "fee-audit"
  | "score";

/** One of the six dashboard sections. */
export type DashboardSection = {
  readonly id: string;
  readonly title: string;
  readonly lede: string;
  readonly cards: readonly DashboardCard[];
  /**
   * A refusal this section has to announce, or `null`.
   *
   * Carried on the section rather than on each card because it is one fact about one pool: stated
   * once it reads as one refusal, and repeated under four cards it would read as four problems.
   * It travels as data so the view cannot decide to announce a refusal that is not there, or to
   * swallow one that is.
   */
  readonly notice: SectionNotice | null;
};

/** The refusal a section announces, in the two parts a reader can act on. */
export type SectionNotice = {
  readonly reason: string;
  /** The evidence that would close the gap, or `null` when no rule fired. */
  readonly missing: string | null;
};
