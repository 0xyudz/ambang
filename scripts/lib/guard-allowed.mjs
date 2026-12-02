/**
 * Positive controls. Each of these MUST lint clean. If one starts failing, a
 * rule has been widened too far and legitimate code can no longer be written.
 */
export const ALLOWED = [
  {
    id: "pure-core-function",
    claim: "a pure core/ function lints clean",
    filename: "core/__guard__.ts",
    code: "export function double(a: number): number {\n  return a * 2;\n}\n",
  },
  {
    id: "adapters-may-use-node",
    claim: "adapters/ may use node built-ins",
    filename: "adapters/__guard__.ts",
    code: 'import { readFileSync } from "node:fs";\nexport const f = (): string => readFileSync("x", "utf8");\n',
  },
  {
    id: "app-may-import-core",
    claim: "app/ may import core/",
    filename: "app/src/__guard__.ts",
    code: 'import { double } from "../../core/math";\nexport const f = (): number => double(2);\n',
  },
  {
    id: "test-may-be-linear",
    claim: "tests are exempt from size metrics so they can be linear",
    filename: "tests/unit/__guard__.test.ts",
    code: buildLinearTest(),
  },
  {
    id: "application-may-import-adapters",
    claim: "application/ may import adapters/",
    filename: "application/__guard__.ts",
    code: 'import { sha256 } from "../adapters/storage/sha256";\nexport const f = (): string => sha256("x");\n',
  },
];

function buildLinearTest() {
  const asserts = Array.from(
    { length: 25 },
    (_, index) => `  expect(values[${index}]).toBe(${index});`,
  );
  return [
    'import { describe, it, expect } from "vitest";',
    'describe("linear", () => {',
    '  it("has many statements", () => {',
    "    const values = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];",
    ...asserts,
    "  });",
    "});",
    "",
  ].join("\n");
}
