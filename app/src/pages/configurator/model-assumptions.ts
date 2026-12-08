/**
 * The assumptions that are in no field, because they are the product's.
 *
 * ## Why these are shown beside the inputs rather than after the result
 *
 * These are the facts a reader is most likely to infer wrongly from a number that looks
 * measured: that the range is centred on today's price (it is centred on the entry
 * price), that TVL held still (it is assumed constant, which is what makes every fee
 * figure a band), and that the entry cost is a quote (it is a fixed fraction the model
 * charges conversion on). Each changes what the result will mean, so each belongs before
 * the reader presses Run rather than after.
 *
 * ## Why the conversion sentence is not written here
 *
 * `conversionDisclosure()` already owns it, and the result card prints the same sentence
 * beside the cost figure it qualifies. Restating it here would let the configure step
 * describe a cost assumption in words the card then contradicts — so the row reads that
 * function and only decides where it sits in the table.
 */
import { conversionDisclosure } from "../../../../core/format/cost-disclosure.js";
import type { ProvenanceRow } from "./param-provenance.js";

/** The three model assumptions, in the order they change the result. */
export function modelAssumptions(): readonly ProvenanceRow[] {
  const conversion = conversionDisclosure();

  return [
    {
      id: "entry-price",
      label: "Entry price",
      value: "first close of the window",
      kind: "assumption",
      note:
        "The range is centred on the price at the start of the lookback, not on the spot price " +
        "today. A range centred on spot would not contain the entry it is measured from.",
    },
    {
      id: "pool-tvl",
      label: "Pool TVL",
      value: "held constant",
      kind: "assumption",
      note:
        "The API returns one current reserve, not a history, so your share of it is computed " +
        "against today's figure. That is why every fee figure is a band.",
    },
    {
      id: conversion.id,
      label: conversion.label,
      // A dash would read as a missing measurement. There is no number here: the row's
      // whole content is the sentence in the note.
      value: "half the position",
      kind: "assumption",
      note: conversion.text,
    },
  ];
}
