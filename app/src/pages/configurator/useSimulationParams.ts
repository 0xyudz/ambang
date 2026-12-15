/**
 * The configurator's state: four typed strings, one toggle, and what they mean.
 *
 * Strings, not numbers, because the input is a text field and `Number("")` is
 * `0`. Holding a number would make "the user cleared the field" and "the user
 * typed zero" the same state, and the second one is a real (and invalid) request
 * while the first is simply an unfinished form.
 *
 * Every value is validated on each keystroke by `param-fields.ts`, which calls the
 * engine's own clamps. A rejection is reported, never applied: the field keeps
 * what the user typed so they can see and fix it.
 */
import { useCallback, useMemo, useState } from "react";

import { buildParams, modelFor, readField } from "./param-fields.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { FieldName, FieldRead } from "./param-fields.js";
import type { SeriesWords } from "./sizing-subject.js";
import type { FeeTier, PoolType } from "../../../../core/types/pool-meta.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

export type FeeTierDraft = {
  readonly value: number;
  readonly source: FeeTier["source"];
};

export type FieldState = {
  readonly raw: string;
  readonly error: string | null;
};

export type SimulationParamsState = {
  readonly fields: Readonly<Record<FieldName, FieldState>>;
  readonly setField: (name: FieldName, raw: string) => void;
  readonly includeCosts: boolean;
  readonly setIncludeCosts: (include: boolean) => void;
  readonly params: SimParams | null;
  /** The first reason the form cannot be submitted, or `null` when it can. */
  readonly blocker: string | null;
  /** What the fee field will tell the receipt, once the user is done editing. */
  readonly feeTierDraft: FeeTierDraft | null;
};

export type UseSimulationParamsInput = {
  readonly poolType: PoolType;
  /** Pre-filled from the snapshot, `null` when no step of the fee chain produced one. */
  readonly feeTier: FeeTier | null;
  readonly defaultLookbackDays: number;
  readonly defaultSizeUsd: number;
  /**
   * The vocabulary of the series, for the one message that names a unit.
   *
   * A lookback outside the clamp prints `Lookback must be between 7 and 730 days.` on a committed
   * file. A live response's candles are hourly, and the same sentence would call the bound 730
   * days when the field counts hours. The default keeps the committed message byte-identical.
   */
  readonly words?: SeriesWords;
};

export const FIELD_ORDER: readonly FieldName[] = ["size", "widthPct", "lookbackDays", "feeTier"];

/** Percent, as the user types it: `0.3`, not `0.003`. */
function feeAsPercent(feeTier: FeeTier | null): string {
  return feeTier === null ? "" : String(feeTier.value * 100);
}

type RawFields = Record<FieldName, string>;
type Reads = Record<FieldName, FieldRead>;

function readAll(raw: RawFields, words: SeriesWords): Reads {
  return {
    size: readField("size", raw.size, words),
    widthPct: readField("widthPct", raw.widthPct, words),
    lookbackDays: readField("lookbackDays", raw.lookbackDays, words),
    feeTier: readField("feeTier", raw.feeTier, words),
  };
}

function toFieldStates(raw: RawFields, reads: Reads): Record<FieldName, FieldState> {
  return Object.fromEntries(
    FIELD_ORDER.map((name) => [name, { raw: raw[name], error: reads[name].error }]),
  ) as Record<FieldName, FieldState>;
}

/** The first rejected field's message, in the order the user reads them. */
function firstBlocker(reads: Reads): string | null {
  for (const name of FIELD_ORDER) {
    const error = reads[name].error;
    if (error !== null) return error;
  }
  return null;
}

export function useSimulationParams(input: UseSimulationParamsInput): SimulationParamsState {
  const words = input.words ?? COMMITTED_WORDS;
  const [raw, setRaw] = useState<RawFields>(() => ({
    size: String(input.defaultSizeUsd),
    widthPct: "10",
    lookbackDays: String(input.defaultLookbackDays),
    feeTier: feeAsPercent(input.feeTier),
  }));
  const [includeCosts, setIncludeCosts] = useState(true);
  const [feeEdited, setFeeEdited] = useState(false);

  const setField = useCallback((name: FieldName, value: string) => {
    setRaw((current) => ({ ...current, [name]: value }));
    if (name === "feeTier") setFeeEdited(true);
  }, []);

  const reads = useMemo(() => readAll(raw, words), [raw, words]);
  const fields = useMemo(() => toFieldStates(raw, reads), [raw, reads]);
  const params = useMemo(
    () => buildParams({ values: pickValues(reads), includeCosts, model: modelFor(input.poolType) }),
    [reads, includeCosts, input.poolType],
  );

  return {
    fields,
    setField,
    includeCosts,
    setIncludeCosts,
    params,
    blocker: firstBlocker(reads),
    feeTierDraft: feeDraft(reads.feeTier.value, input.feeTier, feeEdited),
  };
}

function pickValues(reads: Reads): Record<FieldName, number | null> {
  return {
    size: reads.size.value,
    widthPct: reads.widthPct.value,
    lookbackDays: reads.lookbackDays.value,
    feeTier: reads.feeTier.value,
  };
}

/**
 * The fee's provenance is a fact about where the number came from, so it is
 * derived from whether the user touched the field rather than from whether the
 * value happens to differ. A user who retypes `0.30` over a pre-filled `0.30` has
 * still taken responsibility for the number, and the receipt must say so.
 */
function feeDraft(
  value: number | null,
  snapshotFee: FeeTier | null,
  edited: boolean,
): FeeTierDraft | null {
  if (value === null) return null;
  if (edited || snapshotFee === null) return { value, source: "user" };
  return { value, source: snapshotFee.source };
}
