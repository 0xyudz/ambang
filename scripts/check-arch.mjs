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

import { listFiles, readSource, countCodeLines, extractImportSpecifiers, extractValueImportSpecifiers } from "./lib/arch-scan.mjs";
import {
  LAYER_RULES,
  COVERED_ROOTS,
  SIMULATION_BOUNDARY,
  API_FORBIDDEN,
  isTypeOnlyPath,
  expectedTestPath,
  limitFor,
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
    .concat(listFiles(path.join(ROOT, "api"), ".ts", ROOT))
    .concat(listFiles(path.join(ROOT, "config"), ".ts", ROOT))
    .concat(listFiles(path.join(ROOT, "tests"), ".ts", ROOT));

  const scripts = listFiles(path.join(ROOT, "scripts"), ".mjs", ROOT);
  const allFiles = tsFiles.concat(scripts);

  let worst = { file: null, lines: 0 };

  for (const file of allFiles) {
    const lines = countCodeLines(readSource(ROOT, file));
    if (lines > worst.lines) worst = { file, lines };
    const limit = limitFor(file);
    if (lines > limit) {
      fail(`size: ${file} has ${lines} code lines, limit is ${limit}. Split it.`);
    }
  }

  const total = allFiles.length;
  const biggest = worst.file === null ? "none" : `${worst.file} (${worst.lines})`;
  console.log(
    `${GREEN}ok${RESET}    file size         ${DIM}${total} files, largest ${biggest}${RESET}`,
  );
}

// ---------------------------------------------------------------- 3. tests

function checkTestCoverage() {
  const sourceFiles = COVERED_ROOTS.flatMap((root) => listFiles(path.join(ROOT, root), ".ts", ROOT));
  const testFiles = new Set(listFiles(path.join(ROOT, "tests"), ".ts", ROOT));

  // A build that ships without the test tree still has to pass the layer and size
  // checks, so this arm reports the absence instead of failing every core module.
  // The claim it makes is narrower, and it says so rather than printing "ok" over
  // an empty set.
  if (testFiles.size === 0) {
    console.log(
      `${DIM}skip${RESET}  test coverage     ${DIM}no tests/ tree in this build${RESET}`,
    );
    return;
  }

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

// ---------------------------------------------------------------- 4. boundary

/**
 * The browser must not reach the code that decides or records a run.
 *
 * This is WS-1's claim, made mechanical. `app/` computing a gate for display is
 * fine; `app/` running the use case or minting a receipt is not, because both put
 * the decision back in the process it is meant to constrain.
 *
 * The pure engine is a narrower permission: it yields a result and never a
 * receipt, and the files allowed to call it must also import `require-run`, which
 * this check verifies rather than assumes. See `SIMULATION_BOUNDARY`.
 *
 * Type-only imports are allowed and are why this needs its own scanner:
 * `ResultCard` declares `receipt: Receipt`, and a type is erased before anything
 * runs. See `extractValueImportSpecifiers` for the shapes that count as type-only.
 */
function checkSimulationBoundary() {
  const files = listFiles(path.join(ROOT, "app"), ".ts", ROOT).concat(
    listFiles(path.join(ROOT, "app"), ".tsx", ROOT),
  );

  let refused = 0;

  for (const file of files) {
    refused += checkFileBoundary(file);
  }

  const status = refused === 0 ? `${GREEN}ok${RESET}` : `${RED}FAIL${RESET}`;
  console.log(`${status}    sim boundary      ${DIM}${files.length} browser files checked${RESET}`);
}

/** The boundary violations in one browser file, as a count. */
function checkFileBoundary(file) {
  const source = readSource(ROOT, file);
  const valueImports = extractValueImportSpecifiers(source);
  const allowed = SIMULATION_BOUNDARY.engineAllowed.includes(file);
  let refused = 0;

  for (const specifier of valueImports) {
    const issuance = SIMULATION_BOUNDARY.issuance.find((entry) => entry.pattern.test(specifier));
    if (issuance !== undefined) {
      refused += 1;
      fail(
        `boundary: ${file} imports "${specifier}" (${issuance.reason}) for a value. ` +
          "The browser is not the simulation authority; ask /api/simulation/run instead.",
      );
      continue;
    }

    if (!SIMULATION_BOUNDARY.engine.pattern.test(specifier)) continue;

    if (!allowed) {
      refused += 1;
      fail(
        `boundary: ${file} imports "${specifier}" (the simulation engine) for a value, and ` +
          "is not an allowlisted demonstration. Add it to engineAllowed with a gate, or " +
          "ask /api/simulation/run instead.",
      );
      continue;
    }

    if (!valueImports.some((other) => SIMULATION_BOUNDARY.gateModule.test(other))) {
      refused += 1;
      fail(
        `boundary: ${file} is allowlisted to call the engine but does not import ` +
          "require-run, so the demonstration is not shown to be gated.",
      );
    }
  }

  return refused;
}

// ---------------------------------------------------------------- 5. api/

/**
 * `api/` may only delegate into `application/`.
 *
 * The three serverless entrypoints each claimed in a doc comment that they delegate and that
 * the architecture check kept them thin. Measured, that check did not exist: `check-arch.mjs`
 * scanned `core/`, `adapters/`, `app/`, `config/`, `tests/` and `scripts/`, and never `api/`.
 * A comment that names a fence is worse than no comment, because it is read as evidence.
 *
 * See `API_FORBIDDEN` for what "delegate" means and why type imports are exempt.
 */
function checkApiDelegation() {
  const files = listFiles(path.join(ROOT, "api"), ".ts", ROOT);
  let refused = 0;

  for (const file of files) {
    refused += checkApiFile(file);
  }

  const status = refused === 0 ? `${GREEN}ok${RESET}` : `${RED}FAIL${RESET}`;
  const label = files.length === 0 ? "no entrypoints yet" : `${files.length} entrypoints checked`;
  console.log(`${status}    api delegation    ${DIM}${label}${RESET}`);
}

/** The delegation violations in one entrypoint, as a count. */
function checkApiFile(file) {
  const source = readSource(ROOT, file);
  let refused = 0;

  for (const specifier of extractValueImportSpecifiers(source)) {
    const violation = API_FORBIDDEN.find((entry) => entry.pattern.test(specifier));
    if (violation === undefined) continue;

    refused += 1;
    fail(
      `api: ${file} imports "${specifier}" (${violation.reason}) for a value. ` +
        "api/ must delegate to application/ and hold no logic of its own.",
    );
  }

  return refused;
}

// ---------------------------------------------------------------- run

console.log("");
checkLayerPurity();
checkFileSizes();
checkTestCoverage();
checkSimulationBoundary();
checkApiDelegation();
console.log("");

if (problems.length > 0) {
  for (const problem of problems) console.log(`${RED}${problem}${RESET}`);
  console.log("");
  console.log(`${RED}${problems.length} architecture problem(s).${RESET} Fix them before continuing.`);
  process.exit(1);
}

const testTree = listFiles(path.join(ROOT, "tests"), ".ts", ROOT).length > 0;
console.log(
  `${GREEN}Architecture checks passed.${RESET} ${DIM}Layers are clean and sizes are within limits${
    testTree ? ", and core/ is tested." : ". No tests/ tree was shipped, so coverage was skipped."
  }${RESET}`,
);
if (listFiles(path.join(ROOT, "core"), ".ts", ROOT).length === 0) {
  console.log(`${YELLOW}Note:${RESET} core/ is empty, so purity and coverage had nothing to check.`);
}
