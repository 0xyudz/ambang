/**
 * How much of a coverage panel to render.
 *
 * ## Why this is a shared type and not a boolean
 *
 * Two panels take it — the exit scan and the wrapper basis — and the Pool Detail page
 * flips both at once. A `boolean` at each call site would let one panel be collapsed
 * while the other stayed open, and the two would then be showing different depths of the
 * same page's evidence. Naming the two depths keeps the pair in step, and leaves room for
 * a third without changing a signature to `boolean | "compact" | …`.
 *
 * ## Why `verdict` still prints the disclosure
 *
 * The verdict says what was measured; the disclosure says what the measurement could not
 * see. Collapsing a panel to its verdict and dropping the caveat would produce the most
 * confident-looking version of the panel and the least honest one.
 */

export type PanelDetail = "verdict" | "evidence";
