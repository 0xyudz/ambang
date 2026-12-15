/**
 * Where each configured number came from, as data.
 *
 * ## Why this is a table and not four tooltips
 *
 * The configure step shows four numbers that look alike and are not alike at all: a
 * size the reader typed, a width the reader typed, a lookback the reader typed, and a
 * fee tier that was usually *not* recorded for this pool and is standing in from a
 * venue table. A form that renders all four in identical boxes teaches the reader
 * that all four were measured the same way, and the fee is then trusted as if the API
 * had reported it. So each row carries its own provenance, and the four kinds are
 * named rather than implied.
 *
 * ## Why the fee wording is not written here
 *
 * `FEE_SOURCE_SHORT` already holds the one sentence per fee provenance, and the
 * Discover card, the pool record and the result card print it. A second phrasing here
 * would let the configure step call a venue-typical tier something the result card
 * then calls something else — the drift `core/format/fee-source.ts` exists to stop.
 *
 * ## Why the values are formatted with the shared formatters
 *
 * `formatPct` owns the fraction-versus-points distinction. A row that built its own
 * string could print a fraction as a percent, which is a factor-of-100 error rather
 * than a rounding one.
 */
import { FEE_SOURCE_SHORT } from "../../../../core/format/fee-source.js";
import { formatPct } from "../../../../core/format/pct.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { SeriesWords } from "./sizing-subject.js";
import type { SimulationParamsState } from "./useSimulationParams.js";

/** The ways a number on this screen can come to exist. */
export type ProvenanceKind = "input" | "recorded" | "estimate" | "assumption";

export type ProvenanceRow = {
  readonly id: string;
  readonly label: string;
  /** The value as the reader sees it in the field, or a word for its absence. */
  readonly value: string;
  readonly kind: ProvenanceKind;
  /** One sentence on where the number came from. */
  readonly note: string;
};

/** The heading for each kind, so no screen invents its own vocabulary. */
export const KIND_LABEL: Readonly<Record<ProvenanceKind, string>> = {
  input: "From your input",
  recorded: "Recorded in the snapshot",
  estimate: "Venue-typical estimate",
  assumption: "Model assumption",
};

/**
 * The heading for a recorded value on a live reading, where there is no snapshot to be recorded in.
 *
 * `KIND_LABEL.recorded` says "Recorded in the snapshot", which is exactly true of a committed
 * file and false of a CoinGecko response this browser read a moment ago. The two paths print the
 * same table, so the words are chosen by the subject's own source rather than by the table.
 */
export const LIVE_KIND_LABEL: Readonly<Record<ProvenanceKind, string>> = {
  input: "From your input",
  recorded: "Recorded in the API response",
  estimate: "Venue-typical estimate",
  assumption: "Model assumption",
};

/** The heading for one kind, in the words of the source the row came from. */
export function kindLabel(kind: ProvenanceKind, words: SeriesWords): string {
  return words.source === "live" ? LIVE_KIND_LABEL[kind] : KIND_LABEL[kind];
}

/** A dash is not used: an empty field has a reason, and the reason is a word. */
function valueOr(raw: string, unit: string): string {
  return raw.trim() === "" ? "not entered" : `${raw.trim()}${unit}`;
}

function sizeRow(form: SimulationParamsState): ProvenanceRow {
  return {
    id: "size",
    label: "Position size",
    value: valueOr(form.fields.size.raw, ""),
    kind: "input",
    note:
      "The notional you are asking about. The field opens at a round default so it is never " +
      "blank; nothing fetched this number.",
  };
}

function widthRow(form: SimulationParamsState): ProvenanceRow {
  return {
    id: "widthPct",
    label: "Half-width",
    value: valueOr(form.fields.widthPct.raw, "%"),
    kind: "input",
    note:
      "A half-width around the entry price, not a total range: ±10% spans about 18%. The " +
      "absolute bounds are computed from it.",
  };
}

function lookbackRow(form: SimulationParamsState, words: SeriesWords): ProvenanceRow {
  return {
    id: "lookbackDays",
    label: "Lookback",
    value: valueOr(form.fields.lookbackDays.raw, ` ${words.units}`),
    kind: "input",
    note: lookbackNote(words),
  };
}

/**
 * What the lookback field counts, in the unit the series is actually recorded in.
 *
 * The committed sentence names daily closes and the snapshot's depth, and both are true of a
 * committed file. A live response carries hourly candles, so the same sentence would tell a reader
 * that fifteen hourly closes were fifteen days — the factor-of-24 error this screen's vocabulary
 * exists to prevent, restated in the provenance table.
 */
function lookbackNote(words: SeriesWords): string {
  if (words.source === "live") {
    return (
      `How many ${words.adjective} closes the replay uses, counted back from the newest close the ` +
      "response carried. A window longer than the series cannot be replayed."
    );
  }

  return (
    "How many daily closes the replay uses, counted back from the newest recorded day. The " +
    "field opens at 90 days or the snapshot's full depth, whichever is shorter."
  );
}

/**
 * The fee, which is the one row whose provenance is a live question.
 *
 * Read from `feeTierDraft` rather than from the snapshot: the draft already resolves
 * the three-step chain (recorded value, then the venue table, then the user) and
 * already flips to `user` the moment the field is edited. Asking the snapshot here
 * would report the recorded value even after the reader typed over it.
 */
function feeRow(form: SimulationParamsState): ProvenanceRow {
  const draft = form.feeTierDraft;
  if (draft === null) return unrecordedFee(form);

  if (draft.source === "api") {
    return {
      id: "feeTier",
      label: "Fee tier",
      value: formatPct(draft.value),
      kind: "recorded",
      note: `This pool's own tier, ${FEE_SOURCE_SHORT.api}.`,
    };
  }

  if (draft.source === "dex-default") {
    return {
      id: "feeTier",
      label: "Fee tier",
      value: formatPct(draft.value),
      kind: "estimate",
      note:
        `Not this pool's tier: ${FEE_SOURCE_SHORT["dex-default"]}. Concentrated venues ` +
        "publish several tiers and bind one per pool, so check which one your pool uses.",
    };
  }

  return {
    id: "feeTier",
    label: "Fee tier",
    value: formatPct(draft.value),
    kind: "input",
    note: `You typed this tier (${FEE_SOURCE_SHORT.user}), so it is a claim you are making.`,
  };
}

/** No tier was recorded and this venue has no typical one, so the field is the answer. */
function unrecordedFee(form: SimulationParamsState): ProvenanceRow {
  return {
    id: "feeTier",
    label: "Fee tier",
    value: valueOr(form.fields.feeTier.raw, "%"),
    kind: "input",
    note:
      "No fee tier was recorded for this pool and this venue has no typical tier in the " +
      "config. The number has to come from you, and it is the largest input to the fee.",
  };
}

/** The four configured rows, in the order the form shows them. */
export function paramProvenance(
  form: SimulationParamsState,
  words: SeriesWords = COMMITTED_WORDS,
): readonly ProvenanceRow[] {
  return [sizeRow(form), widthRow(form), lookbackRow(form, words), feeRow(form)];
}
