/**
 * The sentence that says which classification rule decided a pool's capability.
 *
 * ## Why this is a component and not three copies
 *
 * `PoolCard`, `PoolRecord` and `FocusPoolBanner` all state the same fact about the same
 * pool, and before this component they each rendered
 *
 *     Rule <code>R01</code>: {capability.reason}
 *
 * where `reason` *already ends with* `(rule R01)`. The result was a line that printed the
 * rule id twice — `Rule R01: registry-malformed (rule R01)` — on the product's main
 * screen. Three copies of a sentence is how a wording bug survives a review: each copy
 * looked fine on its own.
 *
 * ## Why the id is still rendered separately
 *
 * The reason sentence is prose and the rule id is an identifier a reader may want to copy
 * into a bug report or match against the Phase 3.12 table. So the id keeps its monospace
 * `<code>` treatment and the prose loses the parenthetical that repeated it. The prose
 * keeps its closing period, which the stripped parenthetical sat after.
 *
 * ## Why the stripping is conservative
 *
 * `reason` is produced by `capability.ts`, so the parenthetical is *usually* there — but
 * `data-unavailable` carries a reason from the loader, which has no rule at all and is
 * passed `rule: null`, and so does `authorization-unavailable`, whose reason is the failure's
 * own sentence. This component renders those cases as the bare sentence rather than
 * guessing, and `stripRule` only removes a suffix that actually matches the id it was
 * given, so an unrelated trailing parenthetical is left alone.
 */
import type { Capability } from "../state/capability.js";

export function RuleLine({
  capability,
  className,
}: {
  readonly capability: Capability;
  /** The screen's own class, so each surface keeps its own type scale. */
  readonly className: string;
}) {
  if (capability.rule === null) {
    return <p className={className}>{capability.reason}</p>;
  }

  return (
    <p className={className}>
      Rule <code>{capability.rule}</code>: {stripRule(capability.reason, capability.rule)}
    </p>
  );
}

/**
 * `reason` with a trailing ` (rule R01).` removed, or `reason` unchanged.
 *
 * Only a suffix that names *this* rule is removed. A reason that ends in some other
 * parenthetical is left intact, because the alternative — a generic `replace(/\(rule.*\)/)`
 * — would silently eat a sentence the classifier wrote.
 *
 * ## Why the closing period is conditional
 *
 * This used to append `.` unconditionally, which was right while every `reason` was a machine
 * slug (`registry-malformed`) that carried no terminal punctuation. Since `refusalProse` was
 * introduced, the reason is a complete sentence that already ends in a period, and appending
 * another produced `… this build can read..` on the Intelligence headline — measured in a real
 * browser, not inferred.
 *
 * The period is therefore added only when the remainder does not already end in terminal
 * punctuation. A slug still gains its period, a prose sentence keeps its own, and a reason ending
 * in `?` or `!` is left alone rather than being given a full stop it did not ask for.
 */
export function stripRule(reason: string, rule: string): string {
  const suffix = ` (rule ${rule}).`;
  if (!reason.endsWith(suffix)) return reason;

  const remainder = reason.slice(0, -suffix.length);

  return /[.!?]$/.test(remainder) ? remainder : `${remainder}.`;
}
