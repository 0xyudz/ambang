/**
 * Reports class names that TSX applies and no stylesheet defines.
 *
 * Run with `npm run check:classes`.
 *
 * ## Why this is a separate script rather than a lint rule
 *
 * ESLint sees one file at a time, and this check is inherently cross-file: it
 * compares the JSX vocabulary against the CSS vocabulary. A custom rule could
 * read the filesystem, but it would then need to run on every lint invocation
 * and would slow down the loop a developer actually uses. A separate command
 * runs on demand, prints a short report, and can be wired into `npm run verify`.
 *
 * ## Why the exit code is 1 on a missing class
 *
 * The defect this catches (D-3, D-4 in Phase 10.5) is invisible at runtime: the
 * page renders, nothing throws, and the only symptom is that a component looks
 * wrong. A check that only warns would be a check nobody runs before shipping.
 *
 * ## Why it prints the counts even when it passes
 *
 * "0 problems" is not evidence. "1407 class names defined, 1043 applied, 0
 * applied with no rule" is evidence, and it is what lets a later phase notice
 * that the scan itself broke — a regex that stopped matching would otherwise
 * report a cheerful zero forever.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { auditClasses } from "./lib/class-audit.mjs";
import { CLASS_ALLOWLIST } from "./lib/class-allowlist.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const RED = "\u001b[31m";
const GREEN = "\u001b[32m";
const DIM = "\u001b[2m";
const YELLOW = "\u001b[33m";
const RESET = "\u001b[0m";

const report = auditClasses({ root: ROOT, allowlist: CLASS_ALLOWLIST });

console.log("");
console.log(
  `${DIM}${report.stylesheetFiles.length} stylesheets, ${report.tsxFiles.length} TSX files${RESET}`,
);
console.log(
  `${DIM}${report.definedClassCount} class names defined, ${report.usedClassCount} applied from TSX${RESET}`,
);

if (report.allowlisted.length > 0) {
  console.log("");
  for (const entry of report.allowlisted) {
    console.log(`${DIM}excused  .${entry.className}  (${entry.owner})${RESET}`);
  }
}

if (report.missing.length > 0) {
  console.log("");
  for (const entry of report.missing) {
    const where = entry.sites
      .map((site) => `${site.file}:${site.lines.join(",")}`)
      .join(" ");
    console.log(`${RED}missing  .${entry.className}${RESET}  ${DIM}${where}${RESET}`);
  }
}

if (report.unusedExcuses.length > 0) {
  console.log("");
  for (const className of report.unusedExcuses) {
    console.log(
      `${YELLOW}stale    .${className} is allowlisted but no longer applied anywhere.${RESET}`,
    );
  }
}

if (report.obsoleteExcuses.length > 0) {
  console.log("");
  for (const className of report.obsoleteExcuses) {
    console.log(
      `${YELLOW}obsolete .${className} is allowlisted but a CSS rule defines it. ` +
        `The excuse is false; remove it.${RESET}`,
    );
  }
}

if (report.dynamic.length > 0) {
  console.log("");
  console.log(
    `${DIM}${report.dynamic.length} className expression(s) could not be resolved statically ` +
      `(a runtime table chooses the class). Not counted as failures.${RESET}`,
  );
  if (process.argv.includes("--verbose")) {
    for (const entry of report.dynamic) {
      console.log(`${DIM}  ${entry.file}:${entry.line}  ${entry.expression}${RESET}`);
    }
  }
}

console.log("");

if (
  report.missing.length > 0 ||
  report.unusedExcuses.length > 0 ||
  report.obsoleteExcuses.length > 0
) {
  const parts = [];
  if (report.missing.length > 0) {
    parts.push(
      `${report.missing.length} class name(s) applied with no CSS rule. ` +
        `Add the rule or excuse it in scripts/lib/class-allowlist.mjs.`,
    );
  }
  if (report.unusedExcuses.length > 0) {
    parts.push(`${report.unusedExcuses.length} stale allowlist entr(ies). Remove them.`);
  }
  if (report.obsoleteExcuses.length > 0) {
    parts.push(
      `${report.obsoleteExcuses.length} obsolete allowlist entr(ies): the class has a rule. ` +
        `Remove them.`,
    );
  }
  for (const part of parts) console.log(`${RED}${part}${RESET}`);
  process.exit(1);
}

console.log(
  `${GREEN}Class audit passed.${RESET} ${DIM}Every applied class has a rule or a recorded excuse.${RESET}`,
);
