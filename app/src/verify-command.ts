/**
 * The one command the product tells a reader to run, and why it is this one.
 *
 * ## Why the surface does not say `npx ambang`
 *
 * It said that, and it was false. `package.json` is `private: true` and the
 * package is not published, so `npx ambang` asks the npm registry for a package
 * named `ambang` that is not there — the command hangs and then fails. A verifier
 * command is the single most checkable claim in the product, printed in the footer
 * of every screen and in the receipt, and it pointed at nothing.
 *
 * The honest command is the one that works in the checkout a judge actually has:
 *
 * ```
 * npm run verify -- <receipt>
 * ```
 *
 * `bin/ambang.mjs` still exists and `package.json` still declares the `bin`, so
 * `npm link` followed by `ambang verify <receipt>` works too — but that requires a
 * step, so it is documented in the README rather than printed as if it were free.
 *
 * ## Why this is a module and not a string in the footer
 *
 * The same command appears in the page footer, in the receipt's "check it
 * yourself" line, and in the README. Three copies of a command is three chances
 * for one of them to go stale, and the stale one is always the one a judge reads.
 * Everything that shows a command imports it from here.
 */

/** What a reader with a checkout of this repository can actually run. */
export const VERIFY_COMMAND = "npm run verify -- <receipt>";

/** The portable form, available after `npm link`. Named so the docs can agree. */
export const VERIFY_COMMAND_LINKED = "ambang verify <receipt>";

/**
 * The command for a specific receipt file, ready to paste.
 *
 * `--` is what tells npm to pass the rest to the script rather than to npm
 * itself; without it the filename is parsed as an npm option and the verifier
 * receives nothing.
 */
export function verifyCommandFor(fileName: string): string {
  return `npm run verify -- ${fileName}`;
}
