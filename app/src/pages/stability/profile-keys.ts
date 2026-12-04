/**
 * Moving along the period axis with the keyboard.
 *
 * ## Why this is a pure function
 *
 * The chart is focusable and the arrow keys step a slot at a time, so "what does
 * ArrowRight do on the last slot" is a claim about behaviour a test can make without
 * rendering React. A component that clamped inline would need a render test for each
 * direction and each edge.
 *
 * ## Why only left and right do anything
 *
 * The chart has one axis. `ArrowUp` and `ArrowDown` are the vertical pair, and on a
 * line chart they have no meaning — the value is not something the reader can move.
 * Swallowing them silently would be worse than ignoring them: a reader pressing
 * ArrowDown would believe the chart had responded. They are left to the browser, so
 * they scroll the page as they normally would.
 *
 * ## Why the selection wraps
 *
 * Clamping is the usual choice and it is wrong here: a reader holding ArrowRight to
 * scan the periods would stop at 120 days and have to press a different key to get
 * back, with no signal that anything had happened. Wrapping makes the axis feel
 * finite, which it is — there are five configured periods.
 *
 * ## Why `null` selects the first slot
 *
 * The first arrow press after the chart receives focus has no current slot. Rather
 * than ignoring the key, it selects the first one, so a keyboard user can always get
 * in with one press.
 */
export type ProfileKey = "ArrowLeft" | "ArrowRight";

const PROFILE_KEYS: ReadonlySet<string> = new Set<ProfileKey>(["ArrowLeft", "ArrowRight"]);

export function isProfileKey(key: string): key is ProfileKey {
  return PROFILE_KEYS.has(key);
}

/**
 * The slot after pressing `key`.
 *
 * `count` is the number of periods. The result is always inside it. A selection that
 * was already outside it — a stale slot after the grid shrank — is brought back to
 * the first slot rather than producing `NaN`.
 *
 * The `+ count` before the modulo is what makes moving left from slot 0 wrap to the
 * last slot instead of to a negative index.
 */
export function stepSlot(
  current: number | null,
  key: ProfileKey,
  count: number,
): number {
  if (count < 1) {
    throw new RangeError(
      `stepSlot: the profile must have at least one period, got ${String(count)}.`,
    );
  }

  if (current === null) return 0;
  if (current < 0 || current >= count) return 0;

  const delta = key === "ArrowRight" ? 1 : -1;
  return (current + delta + count) % count;
}
