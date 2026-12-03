/**
 * Counts read off the repository, for the methodology page.
 *
 * ## Why these are scanned and not typed
 *
 * A credibility page that says "6 clamps, 4 layers" is making a claim a judge can
 * check with `ls`. Typing the numbers by hand makes them a claim about the day the
 * page was written, and they rot silently: the seventh clamp gets added, the page
 * still says six, and the one page whose whole job is to be checkable is the one
 * that is wrong.
 *
 * So the numbers are computed here, written into `app/src/state/build-facts.ts` by
 * `scripts/facts.mjs`, and a test re-runs this scan and compares. A stale count
 * fails the suite instead of shipping.
 *
 * ## What is deliberately not counted
 *
 * The number of test *cases* is not here. Vitest reports 1611 while a regex over
 * `it(` counts 1540, because `describe.each` expands a table into 54 cases that
 * appear once in the source. A count that cannot be derived exactly is a count
 * that will eventually be published wrong, so the page reports test **files** —
 * which a directory walk counts exactly — and says so.
 *
 * ## Why a regex for the clamps is acceptable
 *
 * It is one file with one export style, and the count is asserted against the
 * module's own runtime exports by a test, so a rename cannot quietly change the
 * answer without failing.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/** The four layers of `docs/brief/02-architecture.md`, in dependency order. */
export const LAYER_NAMES = ["core", "adapters", "application", "app"];

const CLAMP_FILE = "core/validation/clamps.ts";
const CLAMP_RE = /export function (clamp[A-Za-z]+)\s*\(/g;
const TEST_FILE_RE = /\.test\.tsx?$/;
const TYPE_DIR = "core/types/";

/** How many `clamp*` functions `core/validation/clamps.ts` exports. */
export function countClampFunctions(root) {
  const source = readFileSync(path.join(root, CLAMP_FILE), "utf8");
  const names = new Set();

  for (const match of source.matchAll(CLAMP_RE)) names.add(match[1]);

  return names.size;
}

/** How many of the four layer directories exist on disk. */
export function countLayers(root) {
  return LAYER_NAMES.filter((name) => existsSync(path.join(root, name))).length;
}

/**
 * Every file under `relativeDir`, as repo-relative POSIX paths.
 *
 * `node_modules`, `dist` and `data` are skipped for the same reason the
 * architecture checker skips them: a count that wandered into `node_modules`
 * would be a count of somebody else's code.
 */
export function listFilesUnder(root, relativeDir, predicate) {
  const found = [];

  const walk = (relative) => {
    const absolute = path.join(root, relative);
    let entries;
    try {
      entries = readdirSync(absolute, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "data") continue;

      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(child);
      } else if (entry.isFile() && predicate(child)) {
        found.push(child);
      }
    }
  };

  if (existsSync(path.join(root, relativeDir))) walk(relativeDir);
  return found.sort();
}

/**
 * Engine and format modules, excluding `core/types/`.
 *
 * The type files are declarations rather than behaviour: counting them would let
 * a page claim "55 modules" while a third of them contain no code that runs.
 */
export function countCoreModules(root) {
  return listFilesUnder(
    root,
    "core",
    (file) => file.endsWith(".ts") && !file.startsWith(TYPE_DIR),
  ).length;
}

/** Test files, which a directory walk counts exactly — unlike test cases. */
export function countTestFiles(root) {
  return listFilesUnder(root, "tests", (file) => TEST_FILE_RE.test(file)).length;
}

/** Every figure the methodology page publishes, in one object. */
export function scanFacts(root) {
  return {
    clampFunctions: countClampFunctions(root),
    layers: countLayers(root),
    coreModules: countCoreModules(root),
    testFiles: countTestFiles(root),
  };
}

/** True when `candidate` is a directory, used by the generator's guard. */
export function isDirectory(candidate) {
  try {
    return statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}
