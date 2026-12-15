/**
 * The six sections of the methodology page, as data.
 *
 * ## Why this table exists
 *
 * The in-page contents need the same six ids and labels the sections already carry, and
 * the one failure mode worth designing out is drift: a contents link that scrolls to an
 * id no section has. Keeping the list here means the contents are generated from a table
 * rather than typed twice, and a test can assert every target resolves.
 *
 * ## Why the href is the page, not the fragment
 *
 * This app is hash-routed: `parseRoute` reads everything after the `#` as a route, so an
 * `href="#computes-heading"` would set the hash to `#computes-heading`, which parses as
 * Discover — the reader would be thrown off the page they were reading. The link
 * therefore points at the page itself and the scroll is done by the handler. A reader
 * with scripting disabled lands at the top of this same page rather than on Discover,
 * which is the honest fallback.
 */
export type MethodSection = {
  /** The `id` the section's own `<h2>` already carries. */
  readonly id: string;
  /** The label shown in the contents list. */
  readonly label: string;
};

export const METHOD_SECTIONS: readonly MethodSection[] = [
  { id: "computes-heading", label: "What Ambang computes" },
  { id: "assumes-heading", label: "What Ambang assumes" },
  { id: "refuses-heading", label: "What Ambang does not do" },
  { id: "counts-heading", label: "How big it is" },
  { id: "attribution-heading", label: "Where the data comes from" },
  { id: "limitations-heading", label: "What Ambang cannot do" },
];
