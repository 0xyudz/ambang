/**
 * `check:pins` - the append-only guard for the legacy pin set (Phase 3.12 P4).
 *
 * ## Why this is a script and not only a test
 *
 * The test suite proves the guard *works*. This script proves the *committed file* is
 * still the reviewed one. Those are different claims: a passing suite with a pin quietly
 * deleted would be a suite that never looked at the file the rule is about.
 *
 * It is deliberately runnable on its own - `npm run check:pins` - so a reviewer can check
 * the pin set without running the whole suite, and so a failure names the pin problem
 * before anything else runs.
 *
 * ## Why it is also called from `check-guards.mjs`
 *
 * Because a standalone script is only a guard if something on the routine path runs it.
 * The Stage C.1 review measured the gap: a smuggled pin left the full suite green, and
 * only a reader who remembered `npm run check:pins` saw it. `check-guards.mjs` now calls
 * the same `checkPinSet` this file uses, so `npm run check:guards` and `npm test` fail on
 * a pin edit without anyone having to remember. See `lib/pin-set-check.mjs`.
 *
 * ## What it does not claim
 *
 * Immutability, or attestation. See the header of `legacy-pin-policy.mjs` for exactly
 * what the guard covers and what it leaves to review. Nothing here is signed.
 *
 * Exit 0 when the committed set matches the frozen list, 1 otherwise.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkPinSet } from "./lib/pin-set-check.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const RED = "\u001b[31m";
const GREEN = "\u001b[32m";
const DIM = "\u001b[2m";
const RESET = "\u001b[0m";

function main() {
  const result = checkPinSet(ROOT);

  if (result.ok) {
    const count = result.count;
    console.log(
      `${GREEN}ok${RESET}    legacy pin set   ${DIM}${count} pin${count === 1 ? "" : "s"}, ` +
        `append-only (P4)${RESET}`,
    );
    return 0;
  }

  console.error(`${RED}FAIL${RESET}  legacy pin set   ${DIM}changed since review${RESET}`);
  for (const sentence of result.sentences) {
    console.error(`  - ${sentence}`);
  }
  console.error(
    `\n  The pin set is append-only and frozen (Phase 3.12 P4). Adding a receipt means\n` +
      "  amending FROZEN_PINS in scripts/lib/legacy-pin-policy.mjs in the same commit, so\n" +
      "  the change is visible in the diff. Removing a pin is not supported.",
  );
  return 1;
}

process.exit(main());
