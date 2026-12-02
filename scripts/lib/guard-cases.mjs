/**
 * A guard is one claim about the architecture, expressed as a snippet that must
 * be rejected by a specific ESLint rule. Checking the rule id — not just the
 * exit code — is what stops a guard from silently passing because some other
 * rule happened to fire.
 */
export const GUARDS = [
  {
    id: "core-no-node-imports",
    claim: "core/ cannot import node built-ins",
    filename: "core/__guard__.ts",
    code: 'import { createHash } from "node:crypto";\nexport const f = () => createHash("sha256");\n',
    mustReport: "no-restricted-imports",
  },
  {
    id: "core-no-upper-layers",
    claim: "core/ cannot import adapters/, application/ or app/",
    filename: "core/__guard__.ts",
    code: 'import { client } from "../adapters/coingecko/client";\nexport const f = () => client;\n',
    mustReport: "no-restricted-imports",
  },
  {
    id: "core-no-god-files",
    claim: "core/ cannot import a file named utils/helpers/misc/common/shared",
    filename: "core/__guard__.ts",
    code: 'import { x } from "../utils";\nexport const f = () => x;\n',
    mustReport: "no-restricted-imports",
  },
  {
    id: "core-no-clock",
    claim: "core/ cannot read the clock",
    filename: "core/__guard__.ts",
    code: "export const f = (): number => Date.now();\n",
    mustReport: "no-restricted-properties",
  },
  {
    id: "core-no-randomness",
    claim: "core/ cannot use Math.random",
    filename: "core/__guard__.ts",
    code: "export const f = (): number => Math.random();\n",
    mustReport: "no-restricted-properties",
  },
  {
    id: "core-no-io-globals",
    claim: "core/ cannot use fetch",
    filename: "core/__guard__.ts",
    code: 'export const f = async (): Promise<unknown> => fetch("https://example.com");\n',
    mustReport: "no-restricted-globals",
  },
  {
    id: "adapters-no-upward",
    claim: "adapters/ cannot import application/ or app/",
    filename: "adapters/__guard__.ts",
    code: 'import { x } from "../application/run-simulation";\nexport const f = () => x;\n',
    mustReport: "no-restricted-imports",
  },
  {
    id: "app-no-coingecko",
    claim: "the browser bundle cannot import the Coingecko adapter",
    filename: "app/src/__guard__.ts",
    code: 'import { client } from "../../adapters/coingecko/client";\nexport const f = () => client;\n',
    mustReport: "no-restricted-imports",
  },
  {
    id: "app-no-node-apis",
    claim: "the browser bundle cannot import node built-ins",
    filename: "app/src/__guard__.ts",
    code: 'import { readFileSync } from "node:fs";\nexport const f = () => readFileSync("x");\n',
    mustReport: "no-restricted-imports",
  },
  {
    id: "limit-max-params",
    claim: "no function may take more than 4 parameters",
    filename: "core/__guard__.ts",
    code: "export function f(a: number, b: number, c: number, d: number, e: number): number {\n  return a + b + c + d + e;\n}\n",
    mustReport: "max-params",
  },
  {
    id: "limit-max-statements",
    claim: "no function may exceed 15 statements",
    filename: "core/__guard__.ts",
    code: buildStatementOverflow(),
    mustReport: "max-statements",
  },
  {
    id: "limit-max-lines",
    claim: "no file may exceed 150 lines",
    filename: "core/__guard__.ts",
    code: buildLineOverflow(),
    mustReport: "max-lines",
  },
  {
    id: "limit-complexity",
    claim: "no function may exceed complexity 8",
    filename: "core/__guard__.ts",
    code: buildComplexityOverflow(),
    mustReport: "complexity",
  },
];

function buildStatementOverflow() {
  const lines = Array.from({ length: 20 }, (_, index) => `  total += ${index};`);
  return `export function f(): number {\n  let total = 0;\n${lines.join("\n")}\n  return total;\n}\n`;
}

function buildLineOverflow() {
  const lines = Array.from({ length: 170 }, (_, index) => `export const v${index} = ${index};`);
  return `${lines.join("\n")}\n`;
}

function buildComplexityOverflow() {
  const branches = Array.from(
    { length: 12 },
    (_, index) => `  if (n === ${index}) return ${index};`,
  );
  return `export function f(n: number): number {\n${branches.join("\n")}\n  return -1;\n}\n`;
}
