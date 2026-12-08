import { describe, it, expect } from "vitest";

import { modelAssumptions } from "../../../../app/src/pages/configurator/model-assumptions.js";
import { conversionDisclosure } from "../../../../core/format/cost-disclosure.js";

/**
 * The assumptions that are in no field, because they are the product's.
 *
 * ## Why these need a test at all
 *
 * Each row states something the reader cannot change and might easily infer wrongly: that
 * the range is centred on the entry price rather than spot, that TVL was held constant,
 * and that half the position is charged a conversion. A row that lost its sentence, or
 * that restated a cost disclosure in different words than the result card, would be a
 * quiet contradiction between two screens.
 *
 * ## Why the conversion sentence is compared verbatim
 *
 * `cost-disclosure.ts` owns it and the result card prints it beside the cost figure it
 * qualifies. The assertion is equality, not a substring: "close enough" wording here is
 * exactly the drift this module exists to avoid.
 */
describe("modelAssumptions", () => {
  const rows = modelAssumptions();

  it("returns three assumptions, in the order they change the result", () => {
    expect(rows.map((row) => row.id)).toEqual(["entry-price", "pool-tvl", "conversion"]);
  });

  it("marks every row as an assumption, never as an input or a measurement", () => {
    for (const row of rows) expect(row.kind).toBe("assumption");
  });

  it("gives every row a value word rather than a dash", () => {
    // A dash would read as a measurement that came back empty. There is no measurement
    // here: the row's whole content is the sentence in the note.
    for (const row of rows) {
      expect(row.value.length).toBeGreaterThan(0);
      expect(row.value).not.toBe("\u2014");
    }
  });

  it("says the range is centred on the entry price, not on spot", () => {
    const row = rows.find((candidate) => candidate.id === "entry-price");
    if (row === undefined) throw new Error("no entry-price row");

    expect(row.value).toBe("first close of the window");
    expect(row.note).toContain("not on the spot price");
  });

  it("says TVL was held constant, and that this is why the fee is a band", () => {
    const row = rows.find((candidate) => candidate.id === "pool-tvl");
    if (row === undefined) throw new Error("no pool-tvl row");

    expect(row.value).toBe("held constant");
    expect(row.note).toContain("one current reserve, not a history");
    expect(row.note).toContain("band");
  });

  it("prints the conversion disclosure verbatim, so two screens cannot disagree", () => {
    const disclosure = conversionDisclosure();
    const row = rows.find((candidate) => candidate.id === disclosure.id);
    if (row === undefined) throw new Error(`no ${disclosure.id} row`);

    expect(row.note).toBe(disclosure.text);
    expect(row.label).toBe(disclosure.label);
  });

  it("does not restate the conversion sentence in its own words", () => {
    // A second phrasing is the failure mode: the card says one thing, this table another.
    const disclosure = conversionDisclosure();
    const row = rows.find((candidate) => candidate.id === disclosure.id);
    if (row === undefined) throw new Error("no conversion row");

    // The sentence is long and specific; a paraphrase would be shorter and lose the
    // fraction it names.
    expect(row.note.length).toBe(disclosure.text.length);
  });
});
