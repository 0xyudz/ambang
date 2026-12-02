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
 * Exit 0 when every guard holds, 1 otherwise.
 */
import { GUARDS } from "./lib/guard-cases.mjs";
import { ALLOWED } from "./lib/guard-allowed.mjs";
import { lintSnippet, ConfigError } from "./lib/lint-probe.mjs";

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

await checkGuards();
await checkAllowed();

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
