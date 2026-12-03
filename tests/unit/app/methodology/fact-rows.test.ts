import { describe, it, expect } from "vitest";

import { CASE_COUNT_NOTE, factRows } from "../../../../app/src/pages/methodology/fact-rows.js";
import { BUILD_FACTS } from "../../../../app/src/state/build-facts.js";

/**
 * The published counts, as rows.
 *
 * Each row is a number plus the command that reproduces it. The command is the part
 * worth testing: a page that publishes "102 test files" without a way to check it is
 * asking to be believed. The assertions here are that every row carries a runnable
 * check, and that no row publishes a number the scan does not produce.
 */

const ROWS = factRows(BUILD_FACTS);

function row(id: string) {
  const found = ROWS.find((candidate) => candidate.id === id);

  expect(found, `expected a fact row with id ${id}`).toBeDefined();
  return found!;
}

describe("the rows", () => {
  it("publishes four, each with an id, a value, a label and a check", () => {
    expect(ROWS).toHaveLength(4);

    for (const entry of ROWS) {
      expect(entry.id.length).toBeGreaterThan(0);
      expect(Number.isInteger(entry.value)).toBe(true);
      expect(entry.value).toBeGreaterThan(0);
      expect(entry.label.length).toBeGreaterThan(0);
      expect(entry.check.length).toBeGreaterThan(0);
    }
  });

  it("uses unique ids", () => {
    const ids = ROWS.map((entry) => entry.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every row a command or a path a reader can run", () => {
    // Not a vague "see the source tree": each check names a tool and a target.
    for (const entry of ROWS) {
      expect(entry.check).toMatch(/^(ls|find|grep) /);
    }
  });
});

describe("each row publishes the scanned figure", () => {
  it("publishes the layer count", () => {
    expect(row("layers").value).toBe(BUILD_FACTS.layers);
  });

  it("publishes the core module count", () => {
    expect(row("core-modules").value).toBe(BUILD_FACTS.coreModules);
  });

  it("publishes the clamp count", () => {
    expect(row("clamps").value).toBe(BUILD_FACTS.clampFunctions);
  });

  it("publishes the test file count", () => {
    expect(row("test-files").value).toBe(BUILD_FACTS.testFiles);
  });
});

describe("the labels say what is being counted", () => {
  it("says the core module count excludes type declarations", () => {
    expect(row("core-modules").label).toContain("type declarations excluded");
  });

  it("says the clamp count guards every parameter, which is the claim", () => {
    expect(row("clamps").label).toContain("every parameter");
  });

  it("says the test files mirror the source tree", () => {
    expect(row("test-files").label).toContain("mirroring the source tree");
  });
});

describe("the case-count note", () => {
  it("explains why test cases are absent rather than leaving the reader to wonder", () => {
    expect(CASE_COUNT_NOTE).toContain("describe.each");
    expect(CASE_COUNT_NOTE).toContain("not published");
  });

  it("says files are counted by a walk, which is exact", () => {
    expect(CASE_COUNT_NOTE).toContain("walking the directory");
    expect(CASE_COUNT_NOTE).toContain("exact");
  });

  it("does not itself publish a case count, which is the claim it is making", () => {
    expect(CASE_COUNT_NOTE).not.toMatch(/\b1[0-9]{3}\b/);
  });
});

describe("the rows are English", () => {
  it("carries no Indonesian surface wording", () => {
    const text = ROWS.map((entry) => entry.label).join(" ");

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah"]) {
      expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
