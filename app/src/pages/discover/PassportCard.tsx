/**
 * The pool's risk passport: the four classifications the design draws as a ring with a tick list.
 *
 * ## Why this is a ring plus a list, and what the ring is a picture *of*
 *
 * The design's card is a donut labelled "Overall Low Risk" beside four ticks — mechanism
 * classification, exit dependency, wrapper basis, capability status. It reads as a score, and a
 * score is the one thing this product may not draw without a method behind it: there is no
 * function anywhere in the engine that turns those four findings into a number, and inventing
 * one here would be a new claim wearing a chart's clothes.
 *
 * So the ring draws something that *is* arithmetic: how many of the four classifications were
 * established. Three of four measured is a real share of a real denominator, and its centre says
 * `3 of 4 established` rather than a grade. The four rows below are the ticks, each naming what
 * was found or why it could not be.
 *
 * ## Why "established" and not "passed"
 *
 * `established` is a statement about evidence. A pool whose exit dependency came back `Medium`
 * has had that question *answered*; a pool with no exit scan has not. A ring counting "passed"
 * would reward a pool for having a low reading, which is a judgement this page does not make —
 * and it would mean a genuinely risky pool with complete evidence scored worse than an
 * unmeasured one.
 *
 * ## Why the four rows are the design's own
 *
 * Mechanism classification, exit dependency, wrapper basis and capability status are exactly the
 * four questions the two scans and the classifier already answer. Using the design's four keeps
 * the card's meaning intact instead of substituting a set of easier facts.
 */
import { Donut } from "../../components/charts/Donut.js";
import { Icon } from "../../components/Icon.js";
import { CAPABILITY_LABEL } from "../../state/capability.js";
import { mechanismWord } from "./card-links.js";
import type { Capability } from "../../state/capability.js";
import type { DonutSlice } from "../../components/charts/Donut.js";
import type { BasisPanel } from "../basis/basis-lines.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { ExitPanel } from "../exit/exit-lines.js";

/** One line of the passport: the question, its answer, and whether it was answered at all. */
export type PassportRow = {
  readonly key: string;
  readonly label: string;
  /** The finding, or the reason there is none. */
  readonly reading: string;
  /** `true` when a measurement exists. */
  readonly established: boolean;
};

/**
 * The four rows, from the three readings the page already has.
 *
 * ## Why the answer is the panel's own first line
 *
 * `exit` and `basis` are the same panel values the two evidence cards below print, so this card
 * cannot claim a scan was recorded that the panel beneath it says was not. Each panel's first
 * line is its verdict, and that line's `kind` is `unavailable` exactly when the reading could not
 * be stated — so `established` is read off the panel rather than re-derived from the hook's
 * state. A second derivation here would be a second place where "was this measured" is decided,
 * and the ring and the panel could then disagree about the same scan.
 */
export function passportRows({
  row,
  exit,
  basis,
}: {
  readonly row: DiscoverRow;
  readonly exit: ExitPanel;
  readonly basis: BasisPanel;
}): readonly PassportRow[] {
  return passportRowsOf({
    type: row.snapshot?.pool.type ?? null,
    capability: row.capability,
    exit,
    basis,
  });
}

/**
 * The same four rows, for a caller that holds the mechanism and the capability directly.
 *
 * ## Why the Planner needs this shape
 *
 * The Planner's landing page resolves a pool through `useFocusPool`, which returns a snapshot and
 * a capability but no `DiscoverRow` — there is no Discover card on that page. Rather than build a
 * row-shaped object out of fields the passport never reads (symbols, coverage, index entry) and
 * hand it over as if it were a card, the four rows take exactly what they use. The alternative
 * would be a second copy of this list on the Planner, and a second copy is how the ring on one
 * page comes to count a scan the other page says was never recorded.
 */
export function passportRowsOf({
  type,
  capability,
  exit,
  basis,
}: {
  readonly type: string | null;
  readonly capability: Capability;
  readonly exit: ExitPanel;
  readonly basis: BasisPanel;
}): readonly PassportRow[] {
  return [
    mechanismRow(type),
    {
      key: "exit",
      label: "Exit dependency",
      reading: verdictOf(exit),
      established: establishedIn(exit),
    },
    {
      key: "basis",
      label: "Wrapper basis",
      reading: verdictOf(basis),
      established: establishedIn(basis),
    },
    {
      key: "capability",
      label: "Capability status",
      // The classifier's own word, not a sentence of this component's: the chip at the top of
      // the page and this row must not disagree about what the pool is.
      reading: CAPABILITY_LABEL[capability.state],
      established: true,
    },
  ];
}

/** The mechanism row, from the type the snapshot recorded. */
function mechanismRow(type: string | null): PassportRow {
  const known = type !== null && type !== "unknown";

  return {
    key: "mechanism",
    label: "Mechanism classification",
    reading: known ? mechanismWord(type) : "Not recorded, so the engine has no model to select.",
    established: known,
  };
}

/** A panel's verdict: its first line, which every state supplies. */
function verdictOf(panel: ExitPanel | BasisPanel): string {
  return panel.lines[0]?.text ?? "Nothing was recorded for this measurement.";
}

/** Whether the panel's verdict is a finding rather than a statement of absence. */
function establishedIn(panel: ExitPanel | BasisPanel): boolean {
  return panel.lines[0]?.kind === "finding";
}

/**
 * The ring, with the count of established classifications in its centre.
 *
 * ## Why the ring draws no legend of its own
 *
 * The four rows beside it *are* the key: each names one of the questions and what was found.
 * A legend would print "Classifications established 2 of 4 50% / Not established 2 of 4 50%",
 * which is a second, coarser summary of the same four rows — and at the passport card's width
 * it took half the row and crushed both.
 *
 * `showLegend={false}` is therefore the ring's own opt-out, and it is only honest because the
 * numbers the legend would have carried are printed here instead: the fraction in the centre,
 * the percentage in the sentence under it, and the four rows in full beside it.
 */
export function PassportRing({
  rows,
  source = "committed evidence",
}: {
  readonly rows: readonly PassportRow[];
  /** Where the four answers came from. A live reading is not committed evidence. */
  readonly source?: string;
}) {
  const established = rows.filter((entry) => entry.established).length;
  const total = rows.length;
  const pct = Math.round((established / total) * 100);

  return (
    <div className="passport-ring">
      <Donut
        showLegend={false}
        slices={ringSlices(established, total)}
        summary={
          `${String(established)} of ${String(total)} classifications are established for ` +
          "this pool. The ring counts how many questions were answered, not how safe the pool is."
        }
        centre={
          <>
            <span className="donut__value">{`${String(established)}/${String(total)}`}</span>
            <span className="donut__label">established</span>
          </>
        }
      />
      <p className="passport-ring__caption">
        {`${String(pct)}% of the four questions answered from ${source}`}
      </p>
    </div>
  );
}

/**
 * The two shares the ring is divided into.
 *
 * Two slices, not four: the ring answers one question — how much of the passport was established —
 * and the four individual answers are the list beside it. Four arcs would draw the list again in
 * a shape that cannot be read, since every arc is the same size and carries no label of its own.
 */
function ringSlices(established: number, total: number): readonly DonutSlice[] {
  const pct = Math.round((established / total) * 100);

  return [
    {
      key: "established",
      label: "Classifications established",
      value: `${String(established)} of ${String(total)}`,
      share: `${String(pct)}%`,
      fraction: established / total,
    },
    {
      key: "missing",
      label: "Not established",
      value: `${String(total - established)} of ${String(total)}`,
      share: `${String(100 - pct)}%`,
      fraction: (total - established) / total,
    },
  ];
}

/** The tick list: one row per question, ticked when an answer exists. */
export function PassportList({ rows }: { readonly rows: readonly PassportRow[] }) {
  return (
    <ul className="passport-list">
      {rows.map((entry) => (
        <li
          key={entry.key}
          className={entry.established ? "passport-list__row" : "passport-list__row passport-list__row--open"}
        >
          <span className="passport-list__mark" aria-hidden="true">
            <Icon name={entry.established ? "check" : "info"} />
          </span>
          <span className="passport-list__body">
            <span className="passport-list__label">{entry.label}</span>
            <span className="passport-list__reading">{entry.reading}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
