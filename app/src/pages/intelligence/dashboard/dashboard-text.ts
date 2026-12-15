/**
 * A panel's sentence, as card copy.
 *
 * ## Why this exists
 *
 * Several panels word their lines with `labelledLine`, which pads the label into a ten-character
 * column so the block reads as a column of assumptions in a monospace font. That padding is a
 * *layout* decision belonging to the panel, and it is invisible there because the panel renders
 * those lines in `.assumption`, which preserves whitespace.
 *
 * A dashboard card renders the same sentence in a proportional font at a narrow measure, where the
 * padding is not a column — it is a run of spaces in the middle of a paragraph. Measured in the
 * browser, the trading-hours card printed `Hours     Not measured: this snapshot has no hourly
 * series…`, which reads as a typo rather than as a label.
 *
 * ## Why the fix is here and not in `labelledLine`
 *
 * `labelledLine` is right for the panels that draw a column, and changing it would move every
 * assumption block in the product. The mismatch is in *this* renderer, so the normalisation happens
 * here: the card keeps the panel's wording exactly and changes only the whitespace that carried the
 * panel's layout. No sentence is rewritten, so the card and the evidence still say the same thing.
 */
export function panelSentence(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * The first six and last four characters of a pool address.
 *
 * ## Why a bar needs this and a table does not
 *
 * `exit-lines.ts` names every row by its pool name, and on this pool all twelve stable routes are
 * called `MU / USDC` — the name is the *pair*, not the venue. In the evidence table that is
 * readable, because the Venue column sits beside it. In a bar row there is no second column, so the
 * dashboard drew six bars labelled `MU / USDC` and the reader could not tell which venue held what.
 * Measured in the browser on MU/USDC: the top six rows are meteora, zerofi, meteora, raydium-clmm,
 * meteora, byreal — three of them share a name *and* a venue, so only the address separates them.
 *
 * ## Why the address and not the reserve
 *
 * The reserve is already the bar's length and the share printed at its end. The address is the
 * identity, and it is the one field that is unique per row. The full address is not lost: it is the
 * row's tooltip and its key in the evidence table, so this shortens the label rather than replacing
 * it with something else.
 *
 * `CrossVenueTable` keeps its own copy of this rule for its own column; the two surfaces shorten
 * independently because neither is the other's caller, and a shared module for six characters of
 * slicing would be a worse trade than the six characters.
 */
export function shortAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}\u2026${address.slice(-4)}`;
}
