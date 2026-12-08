/**
 * Verifies that the architecture fences are still standing.
 *
 * `npm run lint` proves the code passes the rules. This script proves the rules
 * themselves still exist and still bite. Those are different claims: an agent
 * that wants to get unblocked can loosen `eslint.config.js`, and every later lint
 * run stays green while the architecture quietly rots.
 *
 * Each guard names the exact rule that must fire. Checking only "did ESLint
 * complain" would let a guard pass because an unrelated rule happened to trip,
 * and checking only "did it exit non-zero" would let a rule downgraded to a
 * warning pass as if it were still enforced.
 *
 * ## Why the pin guard runs here too (Stage C.1.1, M2)
 *
 * The Stage C.1 review measured that `npm run check:pins` was on no routine path: a
 * smuggled pin left the full suite green, and the pin guard only ran if someone
 * remembered it. This script is on the path - the RUNBOOK battery runs it after every
 * session - so it now calls the same `checkPinSet` that `check-pins.mjs` uses. The pin
 * set is the one file whose silent modification matters most, and it is now checked by
 * the command people actually run.
 *
 * This is a wiring change, not a new cryptographic control: an edit that changes both
 * the pin file and `FROZEN_PINS` together still passes. See `lib/pin-set-check.mjs`.
 *
 * Exit 0 when every guard holds, 1 otherwise.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { GUARDS } from "./lib/guard-cases.mjs";
import { ALLOWED } from "./lib/guard-allowed.mjs";
import { lintSnippet, ConfigError } from "./lib/lint-probe.mjs";
import { PIN_FILE, checkPinSet } from "./lib/pin-set-check.mjs";

/**
 * The repository root, from this file's own location rather than the cwd.
 *
 * `check-pins.mjs` already works this way. It matters here because the pin check reads a
 * committed file, and a guard that silently read whatever directory it was invoked from
 * could be pointed at a clean pin file while the real one is dirty.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const RED = "\u001b[31m";
const GREEN = "\u001b[32m";
const DIM = "\u001b[2m";
const RESET = "\u001b[0m";

const failures = [];

/**
 * A broken config throws inside ESLint. That is a failed guard, not a crash:
 * when the config cannot be loaded, nothing is being protected.
 */
async function safeLint(filename, code) {
  try {
    return { ok: true, result: await lintSnippet(filename, code) };
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    return { ok: false, reason: error.message };
  }
}

function report(id, claim, status, detail) {
  const label = { held: `${GREEN}HELD${RESET}`, ok: `${GREEN}OK${RESET}  `, bad: `${RED}OPEN${RESET}` };
  const prefix = label[status];
  const suffix = detail ? ` ${detail}` : ` ${DIM}${claim}${RESET}`;
  console.log(`${prefix}  ${id.padEnd(26)}${suffix}`);
}

async function checkGuards() {
  for (const guard of GUARDS) {
    const probe = await safeLint(guard.filename, guard.code);

    if (!probe.ok) {
      failures.push(`${guard.id}: ${probe.reason}`);
      report(guard.id, guard.claim, "bad", probe.reason);
      continue;
    }

    const { ruleIds } = probe.result;
    if (ruleIds.includes(guard.mustReport)) {
      report(guard.id, guard.claim, "held");
      continue;
    }

    const detail =
      ruleIds.length === 0
        ? `${guard.mustReport} is not firing`
        : `reported [${ruleIds.join(", ")}], expected ${guard.mustReport}`;
    failures.push(`${guard.id}: ${detail}`);
    report(guard.id, guard.claim, "bad", detail);
  }
}

async function checkAllowed() {
  for (const control of ALLOWED) {
    const probe = await safeLint(control.filename, control.code);

    if (!probe.ok) {
      failures.push(`${control.id}: ${probe.reason}`);
      report(control.id, control.claim, "bad", probe.reason);
      continue;
    }

    const { ruleIds, messages } = probe.result;
    if (ruleIds.length === 0) {
      report(control.id, control.claim, "ok");
      continue;
    }

    const detail = `expected clean, got [${ruleIds.join(", ")}]`;
    failures.push(`${control.id}: ${detail}`);
    report(control.id, control.claim, "bad", detail);
    if (messages[0]) console.log(`${DIM}    ${messages[0]}${RESET}`);
  }
}

/**
 * The pin set, through the same function `npm run check:pins` uses.
 *
 * Not an ESLint guard: it reads a committed data file, not a source snippet. It belongs
 * in this script anyway because this script is the one the RUNBOOK battery runs, and a
 * guard nobody runs is not a guard. The claim and the reason are printed in the same
 * shape as the others so a failure reads like every other failure here.
 */
function checkPins() {
  const result = checkPinSet(ROOT);
  const claim = "the legacy pin set is the reviewed one (P4)";

  if (result.ok) {
    report("pins-frozen", claim, "held", `${result.count} pin${result.count === 1 ? "" : "s"}`);
    return;
  }

  const detail = result.sentences[0] ?? `${PIN_FILE} changed since review`;
  failures.push(`pins-frozen: ${detail}`);
  report("pins-frozen", claim, "bad", detail);
  for (const sentence of result.sentences.slice(1)) {
    console.log(`${DIM}    ${sentence}${RESET}`);
  }
}

await checkGuards();
await checkAllowed();
checkPins();

console.log("");

if (failures.length > 0) {
  console.log(`${RED}${failures.length} guard(s) failed.${RESET} The architecture is not protected.`);
  console.log("Do not proceed. Restore eslint.config.js before writing more code.");
  process.exit(1);
}

console.log(
  `${GREEN}All ${GUARDS.length} guards held, ${ALLOWED.length} controls clean.${RESET} ` +
    "The architecture fences are intact.",
);
console.log(`${DIM}The legacy pin set was checked too (P4): see the pins-frozen line above.${RESET}`);
