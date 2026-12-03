/**
 * The sentence under a figure. Required, never optional.
 *
 * The brief states the rule twice: assumptions are printed next to every number,
 * not in a tooltip and not behind an info icon. A rule like that is broken by
 * addition, not by intent — someone adds one more figure to one more component
 * and the line is simply not there. So the prop is `string`, not `string | null`
 * or `string | undefined`: a caller cannot omit it, and cannot pass an empty
 * string without the component refusing.
 *
 * The text itself is built in `core/format/`, because the wording is domain
 * knowledge rather than presentation. This component only decides that it is
 * visible, muted, and directly below the number it belongs to.
 */
export function AssumptionLine({ text }: { readonly text: string }) {
  if (text.trim() === "") {
    // An empty assumption line is worse than a missing one: it looks like the
    // figure was checked and had nothing to declare.
    throw new Error("AssumptionLine: an empty assumption line would claim a figure has no assumptions.");
  }

  return <p className="assumption">{text}</p>;
}
