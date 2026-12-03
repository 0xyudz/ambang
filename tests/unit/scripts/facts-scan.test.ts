import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it, expect, afterAll } from "vitest";

import {
  LAYER_NAMES,
  countClampFunctions,
  countCoreModules,
  countLayers,
  countTestFiles,
  isDirectory,
  listFilesUnder,
  scanFacts,
} from "../../../scripts/lib/facts-scan.mjs";

/**
 * The scanner behind the methodology page's published counts.
 *
 * The page's claim is "these numbers were read off the repository, not typed". That
 * claim is only true while the scanner counts the right things, so each counter is
 * pinned against a synthetic tree whose answer is known by construction, and then
 * against this repository.
 *
 * A counter that silently started counting `core/types/` declarations, or that
 * wandered into `node_modules`, would still return a number. The synthetic cases are
 * what turn "it returns a number" into "it returns the number it says it returns".
 */

const ROOT = process.cwd();
const SCRATCH: string[] = [];

/** A throwaway tree, cleaned up after the file's tests. */
function tree(files: Readonly<Record<string, string>>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "ambang-facts-"));
  SCRATCH.push(dir);

  for (const [relative, contents] of Object.entries(files)) {
    const absolute = path.join(dir, relative);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents, "utf8");
  }

  return dir;
}

afterAll(() => {
  for (const dir of SCRATCH) rmSync(dir, { recursive: true, force: true });
});

describe("countClampFunctions", () => {
  it("counts each exported clamp once, ignoring the call sites", () => {
    const dir = tree({
      "core/validation/clamps.ts": [
        "export function clampSize(value: number): number {",
        "  return clampNumber(value, 1, 10);",
        "}",
        "export function clampWidthPct(value: number): number {",
        "  return clampNumber(value, 1, 100);",
        "}",
        "function clampNumber(value: number, min: number, max: number): number {",
        "  return value;",
        "}",
        "",
      ].join("\n"),
    });

    // `clampNumber` is not exported, so it is not one of the guarded parameters.
    expect(countClampFunctions(dir)).toBe(2);
  });

  it("does not double-count a function mentioned twice", () => {
    const dir = tree({
      "core/validation/clamps.ts":
        "export function clampSize(v: number): number {\n  return clampSize(v);\n}\n",
    });

    expect(countClampFunctions(dir)).toBe(1);
  });
});

describe("countLayers", () => {
  it("counts the four layer directories that exist", () => {
    const dir = tree({
      "core/a.ts": "",
      "adapters/a.ts": "",
      "application/a.ts": "",
      "app/src/a.ts": "",
    });

    expect(countLayers(dir)).toBe(LAYER_NAMES.length);
  });

  it("does not count a layer that is missing", () => {
    const dir = tree({ "core/a.ts": "", "app/src/a.ts": "" });

    expect(countLayers(dir)).toBe(2);
  });
});

describe("countCoreModules", () => {
  it("excludes core/types/, which holds declarations rather than behaviour", () => {
    const dir = tree({
      "core/engine/simulate.ts": "",
      "core/types/candle.ts": "",
      "core/types/sim-params.ts": "",
    });

    expect(countCoreModules(dir)).toBe(1);
  });

  it("skips node_modules, dist and dot directories", () => {
    const dir = tree({
      "core/a.ts": "",
      "core/node_modules/pkg/index.ts": "",
      "core/dist/bundle.ts": "",
      "core/.cache/x.ts": "",
    });

    expect(countCoreModules(dir)).toBe(1);
  });

  it("counts files at any depth, so a nested module cannot hide", () => {
    const dir = tree({
      "core/a.ts": "",
      "core/engine/il/deep/leaf.ts": "",
      "core/engine/il/leaf.tsx": "",
    });

    // `.tsx` is not a `core/` module: the layer is TypeScript modules only.
    expect(countCoreModules(dir)).toBe(2);
  });
});

describe("countTestFiles", () => {
  it("counts .test.ts and .test.tsx and nothing else", () => {
    const dir = tree({
      "tests/unit/a.test.ts": "",
      "tests/unit/b.test.tsx": "",
      "tests/unit/helper.ts": "",
      "tests/fixtures/receipt-sample.json": "{}",
      "tests/unit/nested/c.test.ts": "",
    });

    expect(countTestFiles(dir)).toBe(3);
  });

  it("returns zero for a repository with no tests rather than throwing", () => {
    const dir = tree({ "core/a.ts": "" });

    expect(countTestFiles(dir)).toBe(0);
  });
});

describe("listFilesUnder", () => {
  it("returns repo-relative POSIX paths, sorted", () => {
    const dir = tree({ "core/b.ts": "", "core/a.ts": "", "core/deep/c.ts": "" });

    expect(listFilesUnder(dir, "core", () => true)).toEqual([
      "core/a.ts",
      "core/b.ts",
      "core/deep/c.ts",
    ]);
  });

  it("returns an empty list for a directory that does not exist", () => {
    const dir = tree({ "core/a.ts": "" });

    expect(listFilesUnder(dir, "nowhere", () => true)).toEqual([]);
  });
});

describe("isDirectory", () => {
  it("is true for a directory and false for a file or a missing path", () => {
    const dir = tree({ "core/a.ts": "" });

    expect(isDirectory(path.join(dir, "core"))).toBe(true);
    expect(isDirectory(path.join(dir, "core", "a.ts"))).toBe(false);
    expect(isDirectory(path.join(dir, "missing"))).toBe(false);
  });
});

describe("scanFacts on this repository", () => {
  const facts = scanFacts(ROOT);

  it("finds the four layers the architecture doc names", () => {
    expect(facts.layers).toBe(LAYER_NAMES.length);
  });

  it("counts the clamps the engine actually exports", () => {
    // A floor, not an exact figure: the page publishes the count, and the test that
    // matters is that the published one is this one. Here the claim is only that the
    // regex is not counting zero.
    expect(facts.clampFunctions).toBeGreaterThanOrEqual(6);
  });

  it("counts more core modules than type declarations", () => {
    expect(facts.coreModules).toBeGreaterThan(40);
  });

  it("counts the test files a directory walk sees", () => {
    expect(facts.testFiles).toBeGreaterThan(90);
  });

  it("is deterministic, so the generated module is byte-stable", () => {
    expect(scanFacts(ROOT)).toEqual(facts);
  });
});
