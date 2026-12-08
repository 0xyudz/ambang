/**
 * The one decision the pin guard makes, factored out so two entry points share it.
 *
 * ## Why this is not inlined in `check-pins.mjs`
 *
 * `npm run check:pins` was a standalone script for a while, and the Stage C.1 review
 * measured the consequence: nothing in `npm test`, `npm run check:guards`, or the RUNBOOK
 * battery called it, so a smuggled pin left 244 files and 3,979 tests green. A guard that
 * only runs when someone remembers it is a guard that is not on the path.
 *
 * `check-guards.mjs` is on the path - the RUNBOOK battery runs it after every session. It
 * now calls this module, and so does `check-pins.mjs`. Sharing the function rather than
 * the code is what keeps the two from disagreeing about what "frozen" means, which is the
 * same reasoning that put `decideLegacyPin` in `core/receipt/legacy-pin.ts`.
 *
 * ## What it does not claim
 *
 * Immutability, or attestation. Both the pin file and `FROZEN_PINS` live in this
 * repository, so an edit that moves both together passes. This raises the cost of a silent
 * edit from one file to two; it does not make the edit impossible. Nothing is signed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describePinSetProblems, pinSetProblems } from "./legacy-pin-policy.mjs";

/** Where the pin set lives, relative to the repository root. */
const PIN_PATH = ["data", "receipts", "legacy-pins.json"];

/** The path as one string, for sentences a reader can act on. */
export const PIN_FILE = PIN_PATH.join("/");

/**
 * Reads and judges the committed pin set.
 *
 * Returns sentences rather than throwing: a missing or unparseable file is a *result* of
 * the check, not a crash. `count` is the number of pins the file carries, which is only
 * meaningful when `ok` is true.
 */
export function checkPinSet(root) {
  let value;
  try {
    value = JSON.parse(readFileSync(join(root, ...PIN_PATH), "utf8"));
  } catch (error) {
    return {
      ok: false,
      count: 0,
      sentences: [`${PIN_FILE} could not be read: ${messageOf(error)}`],
    };
  }

  const problems = pinSetProblems(value);
  const ok =
    problems.structural.length === 0 &&
    problems.removed.length === 0 &&
    problems.changed.length === 0 &&
    problems.added.length === 0;

  return {
    ok,
    count: ok ? value.pins.length : 0,
    sentences: describePinSetProblems(problems),
  };
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}
