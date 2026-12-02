import { describe, it, expect } from "vitest";

import {
  countCodeLines,
  extractImportSpecifiers,
} from "../../../scripts/lib/arch-scan.mjs";
import {
  CORE_FORBIDDEN,
  APP_FORBIDDEN,
  ADAPTERS_FORBIDDEN,
  expectedTestPath,
  isTypeOnlyPath,
  limitFor,
} from "../../../scripts/lib/arch-rules.mjs";
import type { ForbiddenRule } from "../../../scripts/lib/arch-rules.mjs";

/**
 * The architecture checker is the thing that enforces every other claim in the
 * README. If its own matchers silently stop matching, every later "the
 * architecture is clean" statement becomes false while the tool still prints
 * green. These tests pin the matchers themselves.
 */

type ForbiddenRuleLocal = ForbiddenRule;

function violates(rules: readonly ForbiddenRuleLocal[], specifier: string): boolean {
  return rules.some((rule) => rule.pattern.test(specifier));
}

describe("extractImportSpecifiers", () => {
  it("finds a named import", () => {
    const source = 'import { a } from "../core/types/candle.js";';
    expect(extractImportSpecifiers(source)).toEqual(["../core/types/candle.js"]);
  });

  it("finds a type-only import", () => {
    const source = 'import type { Candle } from "./candle.js";';
    expect(extractImportSpecifiers(source)).toEqual(["./candle.js"]);
  });

  it("finds a side-effect import with no bindings", () => {
    const source = 'import "./polyfill.js";';
    expect(extractImportSpecifiers(source)).toEqual(["./polyfill.js"]);
  });

  it("finds a re-export", () => {
    const source = 'export { a } from "./a.js";';
    expect(extractImportSpecifiers(source)).toEqual(["./a.js"]);
  });

  it("finds several imports across lines", () => {
    const source = [
      'import { a } from "./a.js";',
      'import { b } from "./b.js";',
    ].join("\n");
    expect(extractImportSpecifiers(source)).toEqual(["./a.js", "./b.js"]);
  });

  it("returns nothing for a file with no imports", () => {
    expect(extractImportSpecifiers("export const a = 1;")).toEqual([]);
  });
});

describe("core purity rules", () => {
  it("rejects node built-ins", () => {
    expect(violates(CORE_FORBIDDEN, "node:crypto")).toBe(true);
    expect(violates(CORE_FORBIDDEN, "fs")).toBe(true);
    expect(violates(CORE_FORBIDDEN, "path")).toBe(true);
  });

  it("rejects upper layers", () => {
    expect(violates(CORE_FORBIDDEN, "../adapters/coingecko/client.js")).toBe(true);
    expect(violates(CORE_FORBIDDEN, "../application/run.js")).toBe(true);
  });

  it("rejects every shape of a god-file import", () => {
    expect(violates(CORE_FORBIDDEN, "../utils")).toBe(true);
    expect(violates(CORE_FORBIDDEN, "../utils/index.js")).toBe(true);
    expect(violates(CORE_FORBIDDEN, "../../helpers/format.js")).toBe(true);
    expect(violates(CORE_FORBIDDEN, "./common.js")).toBe(true);
  });

  it("allows a sibling import whose name merely contains a banned word", () => {
    // A file called `path-utils.ts` is a legitimate, specific name. Only an
    // import of a *directory* named utils/helpers/etc is the banned shape.
    expect(violates(CORE_FORBIDDEN, "../range/path-utils.js")).toBe(false);
    expect(violates(CORE_FORBIDDEN, "./candle.js")).toBe(false);
    expect(violates(CORE_FORBIDDEN, "./simulate-io.js")).toBe(false);
  });

  it("allows core importing core", () => {
    expect(violates(CORE_FORBIDDEN, "../types/candle.js")).toBe(false);
    expect(violates(CORE_FORBIDDEN, "./il/constant-product.js")).toBe(false);
  });
});

describe("adapters rules", () => {
  it("rejects reaching into application or app", () => {
    expect(violates(ADAPTERS_FORBIDDEN, "../application/run.js")).toBe(true);
    expect(violates(ADAPTERS_FORBIDDEN, "../app/main.js")).toBe(true);
  });

  it("allows node built-ins and core types", () => {
    expect(violates(ADAPTERS_FORBIDDEN, "node:fs")).toBe(false);
    expect(violates(ADAPTERS_FORBIDDEN, "../../core/types/pool-meta.js")).toBe(false);
  });
});

describe("app rules", () => {
  it("rejects the Coingecko adapter, which would ship the API key to the browser", () => {
    expect(violates(APP_FORBIDDEN, "../../adapters/coingecko/client.js")).toBe(true);
  });

  it("rejects node built-ins", () => {
    expect(violates(APP_FORBIDDEN, "node:fs")).toBe(true);
  });

  it("allows importing core and application", () => {
    expect(violates(APP_FORBIDDEN, "../../core/types/candle.js")).toBe(false);
    expect(violates(APP_FORBIDDEN, "../../application/run-simulation.js")).toBe(false);
  });
});

describe("countCodeLines matches what ESLint counts", () => {
  it("ignores blank lines", () => {
    expect(countCodeLines("export const a = 1;\n\n\nexport const b = 2;")).toBe(2);
  });

  it("ignores whole-line comments", () => {
    expect(countCodeLines("// note\nexport const a = 1;")).toBe(1);
  });

  it("ignores a multi-line block comment", () => {
    const source = "/*\n  several\n  lines\n*/\nexport const a = 1;";
    expect(countCodeLines(source)).toBe(1);
  });

  it("counts code that follows a closing block comment on the same line", () => {
    expect(countCodeLines("*/ export const a = 1;")).toBe(1);
  });

  it("counts a line of code that ends with an opening block comment", () => {
    expect(countCodeLines("export const a = 1; /* trailing")).toBe(1);
  });
});

describe("test path mapping", () => {
  it("mirrors core subfolders", () => {
    expect(expectedTestPath("core/engine/il/constant-product.ts")).toBe(
      "tests/unit/engine/il/constant-product.test.ts",
    );
  });

  it("keeps the config folder so config tests do not collide with core tests", () => {
    expect(expectedTestPath("config/load-config.ts")).toBe(
      "tests/unit/config/load-config.test.ts",
    );
  });

  it("treats only core/types as type-only", () => {
    expect(isTypeOnlyPath("core/types/candle.ts")).toBe(true);
    expect(isTypeOnlyPath("core/engine/simulate.ts")).toBe(false);
    expect(isTypeOnlyPath("config/load-config.ts")).toBe(false);
  });
});

describe("size limits agree with eslint.config.js", () => {
  // This block exists because the two disagreed once: check-arch rejected a
  // 161-line test file that ESLint accepted. A checker that reports a limit the
  // linter does not enforce is a false alarm, and false alarms teach the reader
  // to ignore the checker.
  it("allows 400 lines for a test file", () => {
    expect(limitFor("tests/unit/hash/canonicalize.test.ts")).toBe(400);
  });

  it("allows 400 lines for a script", () => {
    expect(limitFor("scripts/check-arch.mjs")).toBe(400);
  });

  it("holds source files to 150 lines", () => {
    expect(limitFor("core/hash/canonicalize.ts")).toBe(150);
    expect(limitFor("config/load-config.ts")).toBe(150);
    expect(limitFor("adapters/storage/sha256.ts")).toBe(150);
  });
});
