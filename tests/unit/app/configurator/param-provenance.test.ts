import { describe, it, expect } from "vitest";

import {
  KIND_LABEL,
  paramProvenance,
} from "../../../../app/src/pages/configurator/param-provenance.js";
import type { SimulationParamsState } from "../../../../app/src/pages/configurator/useSimulationParams.js";
import type { FeeTier } from "../../../../core/types/pool-meta.js";
import type { FieldName } from "../../../../app/src/pages/configurator/param-fields.js";

/**
 * Where each configured number came from, measured against the four ways it can exist.
 *
 * ## Why the fee row is the whole point of this file
 *
 * Three of the four rows are trivially "from your input". The fee is not: it is usually a
 * venue-typical estimate standing in for a value the API never returned, and a form that
 * renders all four in identical boxes teaches the reader that all four were measured the
 * same way. So the interesting assertions are that a `dex-default` tier is labelled an
 * estimate and never a recording, that a user-typed tier is labelled the reader's own
 * claim, and that a venue with no tier at all says so rather than showing a number.
 *
 * ## Why the wording is checked against `FEE_SOURCE_SHORT`
 *
 * `core/format/fee-source.ts` owns the sentence per provenance and the result card prints
 * the same strings. A second phrasing here would let this screen call a venue-typical tier
 * something the card then calls something else.
 */

function form(input: {
  raw?: Partial<Record<FieldName, string>>;
  draft?: { value: number; source: FeeTier["source"] } | null;
}): SimulationParamsState {
  const raw: Record<FieldName, string> = {
    size: "1000",
    widthPct: "10",
    lookbackDays: "90",
    feeTier: "0.25",
    ...input.raw,
  };

  return {
    fields: {
      size: { raw: raw.size, error: null },
      widthPct: { raw: raw.widthPct, error: null },
      lookbackDays: { raw: raw.lookbackDays, error: null },
      feeTier: { raw: raw.feeTier, error: null },
    },
    setField: () => undefined,
    includeCosts: true,
    setIncludeCosts: () => undefined,
    params: null,
    blocker: null,
    feeTierDraft: input.draft === undefined ? { value: 0.0025, source: "dex-default" } : input.draft,
  };
}

function rowOf(state: SimulationParamsState, id: string) {
  const row = paramProvenance(state).find((candidate) => candidate.id === id);
  if (row === undefined) throw new Error(`no row ${id}`);
  return row;
}

describe("paramProvenance: the four rows", () => {
  it("covers size, width, lookback and fee, in the order the form shows them", () => {
    expect(paramProvenance(form({})).map((row) => row.id)).toEqual([
      "size",
      "widthPct",
      "lookbackDays",
      "feeTier",
    ]);
  });

  it("gives every row a label, a value and a note", () => {
    for (const row of paramProvenance(form({}))) {
      expect(row.label.length).toBeGreaterThan(0);
      expect(row.value.length).toBeGreaterThan(0);
      expect(row.note.length).toBeGreaterThan(20);
    }
  });

  it("marks the three typed fields as the reader's own input", () => {
    for (const id of ["size", "widthPct", "lookbackDays"]) {
      expect(rowOf(form({}), id).kind).toBe("input");
    }
  });

  it("prints the typed value with its unit", () => {
    const state = form({ raw: { size: "2500", widthPct: "8", lookbackDays: "30" } });

    expect(rowOf(state, "size").value).toBe("2500");
    expect(rowOf(state, "widthPct").value).toBe("8%");
    expect(rowOf(state, "lookbackDays").value).toBe("30 days");
  });

  it("says a field is not entered rather than printing a dash", () => {
    // A dash reads as "measured, and the answer was nothing". An empty field has a
    // reason — the reader has not typed yet — and the reason is a word.
    expect(rowOf(form({ raw: { size: "" } }), "size").value).toBe("not entered");
  });
});

describe("paramProvenance: the fee, which is the one row whose source is a question", () => {
  it("calls a recorded tier a recording", () => {
    const row = rowOf(form({ draft: { value: 0.0005, source: "api" } }), "feeTier");

    expect(row.kind).toBe("recorded");
    expect(row.value).toBe("0.05%");
    expect(row.note).toContain("This pool's own tier");
  });

  it("calls a venue-typical tier an estimate, and says it is not this pool's", () => {
    const row = rowOf(form({ draft: { value: 0.0025, source: "dex-default" } }), "feeTier");

    expect(row.kind).toBe("estimate");
    expect(row.value).toBe("0.25%");
    expect(row.note).toContain("Not this pool's tier");
    expect(row.note).toContain("a typical tier for this venue");
    // The claim that would be false: that the API measured this number.
    expect(row.note).not.toContain("measured by Coingecko");
  });

  it("calls a typed tier the reader's own claim", () => {
    const row = rowOf(form({ draft: { value: 0.003, source: "user" } }), "feeTier");

    expect(row.kind).toBe("input");
    expect(row.value).toBe("0.30%");
    expect(row.note).toContain("You typed this tier");
    expect(row.note).toContain("a claim you are making");
  });

  it("explains an absent tier instead of inventing one", () => {
    // PancakeSwap v3 has no `dexDefaults` entry and its snapshot records `feeTier: null`,
    // so the draft is null and there is genuinely nothing to show.
    const row = rowOf(form({ draft: null, raw: { feeTier: "" } }), "feeTier");

    expect(row.kind).toBe("input");
    expect(row.value).toBe("not entered");
    expect(row.note).toContain("No fee tier was recorded for this pool");
    expect(row.note).toContain("has to come from you");
  });

  it("reads the draft, not the raw field, so an edit flips the source", () => {
    // The same typed value with two different drafts must produce two different kinds: the
    // draft is what carries the provenance, and the raw string cannot know it.
    const asEstimate = rowOf(form({ draft: { value: 0.0025, source: "dex-default" } }), "feeTier");
    const asInput = rowOf(form({ draft: { value: 0.0025, source: "user" } }), "feeTier");

    expect(asEstimate.kind).toBe("estimate");
    expect(asInput.kind).toBe("input");
  });
});

describe("KIND_LABEL", () => {
  it("names each kind in words a reader uses", () => {
    expect(KIND_LABEL.input).toBe("From your input");
    expect(KIND_LABEL.recorded).toBe("Recorded in the snapshot");
    expect(KIND_LABEL.estimate).toBe("Venue-typical estimate");
    expect(KIND_LABEL.assumption).toBe("Model assumption");
  });

  it("never says 'measured' for the estimate kind", () => {
    // The one substitution that would make the table dishonest.
    expect(KIND_LABEL.estimate.toLowerCase()).not.toContain("measured");
  });
});
