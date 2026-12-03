/**
 * The published counts, phrased so a reader can check each one.
 *
 * ## Why each row says how to check it
 *
 * "102 test files" is a claim. "`find tests -name '*.test.ts*' | wc -l`" is a claim
 * a reader can settle in ten seconds. A credibility page that publishes a number
 * without the command that reproduces it is asking to be believed rather than
 * checked, which is the opposite of what this page is for.
 *
 * ## Why test *cases* are absent
 *
 * Vitest reports more cases than there are `it(` calls in the source: `describe.each`
 * expands one table into many cases. A regex cannot count that exactly, so the
 * number would be a guess dressed as a measurement. Test **files** are counted by a
 * directory walk, exactly, and the note says so rather than leaving the reader to
 * wonder why cases are missing.
 */
import type { BuildFacts } from "../../state/build-facts.js";

export type FactRow = {
  readonly id: string;
  readonly value: number;
  readonly label: string;
  /** The command or path that reproduces this number. */
  readonly check: string;
};

export function factRows(facts: BuildFacts): readonly FactRow[] {
  return [
    {
      id: "layers",
      value: facts.layers,
      label: "architectural layers",
      check: "ls -d core adapters application app",
    },
    {
      id: "core-modules",
      value: facts.coreModules,
      label: "modules under core/ (type declarations excluded)",
      check: "find core -name '*.ts' -not -path 'core/types/*' | wc -l",
    },
    {
      id: "clamps",
      value: facts.clampFunctions,
      label: "clamp functions guarding every parameter",
      check: "grep -c 'export function clamp' core/validation/clamps.ts",
    },
    {
      id: "test-files",
      value: facts.testFiles,
      label: "test files, mirroring the source tree",
      check: "find tests -name '*.test.ts' -o -name '*.test.tsx' | wc -l",
    },
  ];
}

/**
 * Why the page publishes files rather than cases.
 *
 * Kept as a string beside the rows so the sentence and the numbers are changed in
 * one place, and so a test can assert the claim is present without rendering.
 */
export const CASE_COUNT_NOTE =
  "Test cases are not published: `describe.each` expands one table into many cases, " +
  "so no source scan counts them exactly. Test files are counted by walking the " +
  "directory, which is exact.";
