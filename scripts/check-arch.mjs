/**
 * Verifies the architecture claims that lint cannot check on its own.
 *
 * `npm run lint` enforces per-file limits and forbidden imports inside known
 * layers. This script checks the properties that only exist across files:
 *
 *   1. Layer purity   — no file in a layer imports upward or pulls a banned SDK.
 *   2. File size      — the 150-line cap, counted the way ESLint counts it.
 *   3. Test coverage  — every non-type file under `core/` has a matching test.
 *
 * The third check is the one that keeps `core/` honest. A pure function with no
 * test is a claim with no evidence, and `core/` is where every number the user
 * sees is produced.
 *
 * Exit 0 when all three pass, 1 otherwise.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { listFiles, readSource, countCodeLines, extractImportSpecifiers } from "./lib/arch-scan.mjs";
import {
  LAYER_RULES,
  SIZE_LIMITS,
  COVERED_ROOTS,
  isTypeOnlyPath,
  expectedTestPath,
} from "./lib/arch-rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const RED = "\u001b[31m";
const GREEN = "\u001b[32m";
const DIM = "\u001b[2m";
const YELLOW = "\u001b[33m";
const RESET = "\u001b[0m";

const problems = [];

function fail(message) {
  problems.push(message);
}

// ---------------------------------------------------------------- 1. purity

function checkLayerPurity() {
  let checked = 0;

  for (const rule of LAYER_RULES) {
    const files = listFiles(path.join(ROOT, rule.layer), ".ts", ROOT);
    for (const file of files) {
      checked += 1;
      const source = readSource(ROOT, file);
      for (const specifier of extractImportSpecifiers(source)) {
        const violation = rule.forbidden.find((entry) => entry.pattern.test(specifier));
        if (violation) {
          fail(
            `purity: ${file} imports "${specifier}" (${violation.reason}). ` +
              `${rule.layer}/ may not import that.`,
          );
        }
      }
    }
  }

  const label = checked === 0 ? "no files yet" : `${checked} files`;
  console.log(`${GREEN}ok${RESET}    layer purity      ${DIM}${label} checked${RESET}`);
}

// ---------------------------------------------------------------- 2. size

function checkFileSizes() {
  const tsFiles = listFiles(path.join(ROOT, "core"), ".ts", ROOT)
    .concat(listFiles(path.join(ROOT, "adapters"), ".ts", ROOT))
    .concat(listFiles(path.join(ROOT, "application"), ".ts", ROOT))
    .concat(listFiles(path.join(ROOT, "app"), ".ts", ROOT))
    .concat(listFiles(path.join(ROOT, "app"), ".tsx", ROOT))
    .concat(listFiles(path.join(ROOT, "config"), ".ts", ROOT))
    .concat(listFiles(path.join(ROOT, "tests"), ".ts", ROOT));

  let worst = { file: null, lines: 0 };

  for (const file of tsFiles) {
    const lines = countCodeLines(readSource(ROOT, file));
    if (lines > worst.lines) worst = { file, lines };
    if (lines > SIZE_LIMITS.ts) {
      fail(`size: ${file} has ${lines} code lines, limit is ${SIZE_LIMITS.ts}. Split it.`);
    }
  }

  const scripts = listFiles(path.join(ROOT, "scripts"), ".mjs", ROOT);
  for (const file of scripts) {
    const lines = countCodeLines(readSource(ROOT, file));
    if (lines > worst.lines) worst = { file, lines };
    if (lines > SIZE_LIMITS.mjs) {
      fail(`size: ${file} has ${lines} code lines, limit is ${SIZE_LIMITS.mjs}. Split it.`);
    }
  }

  const total = tsFiles.length + scripts.length;
  const biggest = worst.file === null ? "none" : `${worst.file} (${worst.lines})`;
  console.log(
    `${GREEN}ok${RESET}    file size         ${DIM}${total} files, largest ${biggest}${RESET}`,
  );
}

// ---------------------------------------------------------------- 3. tests

function checkTestCoverage() {
  const sourceFiles = COVERED_ROOTS.flatMap((root) => listFiles(path.join(ROOT, root), ".ts", ROOT));
  const testFiles = new Set(listFiles(path.join(ROOT, "tests"), ".ts", ROOT));

  let exempt = 0;
  let tested = 0;
  const missing = [];

  for (const file of sourceFiles) {
    if (isTypeOnlyPath(file)) {
      exempt += 1;
      continue;
    }
    const expected = expectedTestPath(file);
    if (testFiles.has(expected)) {
      tested += 1;
      continue;
    }
    missing.push({ file, expected });
  }

  for (const entry of missing) {
    fail(`coverage: ${entry.file} has no test. Expected ${entry.expected}`);
  }

  const status = missing.length === 0 ? `${GREEN}ok${RESET}` : `${RED}FAIL${RESET}`;
  const detail =
    sourceFiles.length === 0
      ? "no source files yet"
      : `${sourceFiles.length} source files, ${tested} tested, ${exempt} exempt (types)`;
  console.log(`${status}    test coverage     ${DIM}${detail}${RESET}`);
}

// ---------------------------------------------------------------- run

console.log("");
checkLayerPurity();
checkFileSizes();
checkTestCoverage();
console.log("");

if (problems.length > 0) {
  for (const problem of problems) console.log(`${RED}${problem}${RESET}`);
  console.log("");
  console.log(`${RED}${problems.length} architecture problem(s).${RESET} Fix them before continuing.`);
  process.exit(1);
}

console.log(`${GREEN}Architecture checks passed.${RESET} ${DIM}Layers are clean, sizes are within limits, core/ is tested.${RESET}`);
if (listFiles(path.join(ROOT, "core"), ".ts", ROOT).length === 0) {
  console.log(`${YELLOW}Note:${RESET} core/ is empty, so purity and coverage had nothing to check.`);
}
