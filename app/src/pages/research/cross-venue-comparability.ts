/**
 * The five comparability verdicts, and the shape a compared metric takes.
 *
 * ## Why comparability is a property of a metric and not of a pool pair
 *
 * "Are these two pools comparable?" is the wrong question, and it is the one the
 * earlier implementation answered: if both pools had *any* data, every metric was
 * marked comparable. But a pair can have a usable price on both sides and no fee on
 * either, or a 24h volume window on one side and an unspecified one on the other. Each
 * metric is a different question with a different answer, so each metric carries its
 * own verdict and its own reason.
 *
 * ## Why the verdicts are five and not three
 *
 * The three the UI had — comparable / partial / unavailable — collapsed findings a
 * reader needs kept apart:
 *
 *   - `insufficient-data` — the comparison is not bad, it is unanswered: one side is
 *     missing the metric, or only one pool matches the pair at all.
 *   - `unverified-identity` — the two sides may not hold the same token pair. Comparing
 *     them would be comparing two different assets, which is worse than no number.
 *
 * `not-comparable` is kept separate from `insufficient-data` because both sides *do*
 * report the metric and it still cannot be compared — different units, or different
 * observation windows. A reader can act on that difference: the data exists and is
 * simply not the same measurement.
 */
export type Comparability =
  | "comparable"
  | "partial"
  | "not-comparable"
  | "insufficient-data"
  | "unverified-identity";

/**
 * One metric, as it reads on one side of the comparison.
 *
 * `value` is `null` whenever the verdict is not `comparable`, so a component cannot
 * render a figure for a metric the module has refused to compare. The reason is never
 * empty: a verdict without a reason is a guess dressed as a finding.
 */
export type ComparableMetric = {
  /** What the metric is, in the reader's terms. */
  readonly label: string;
  readonly comparability: Comparability;
  readonly reason: string;
  readonly value: string | null;
};

/** The word a reader sees for each verdict, in one place so the table and legend agree. */
export const COMPARABILITY_LABEL: Readonly<Record<Comparability, string>> = {
  comparable: "Comparable",
  partial: "Partial",
  "not-comparable": "Not comparable",
  "insufficient-data": "Insufficient data",
  "unverified-identity": "Unverified identity",
};
