import { describe, it, expect } from "vitest";

import {
  ENGINE_MODULE,
  ISSUANCE_MODULE,
  engineCallSites,
  exportNamesOf,
  gateEvidence,
  issuanceCallSites,
  moduleFacts,
  reexportsOf,
} from "../../scripts/lib/source-scan.mjs";
import { violationsOf } from "../../scripts/lib/no-bypass-rules.mjs";

/**
 * Negative controls for the structural scan.
 *
 * ## Why this exists
 *
 * A source-scanning test that never fails is indistinguishable from one that cannot fail.
 * `stage-c-no-bypass.test.ts` asserts the production tree is clean; if its analyzer were
 * broken it would report clean on a tree with a hole in it, and the whole Stage C claim
 * would rest on a broken instrument.
 *
 * This file is the positive control. Each case below is a **bypass the Stage C review
 * demonstrated against the old substring matcher**, and each one now must be caught. The
 * first version of this file tested the old matcher's behaviour, which was the wrong
 * thing to pin: it proved the broken instrument still worked.
 *
 * ## Why the cases are shaped as whole modules
 *
 * The analyzer resolves imports, so a fragment with a call and no import is not a
 * realistic input — it is a call to a function nobody defined. Each case therefore
 * declares its own import, which is what makes "aliased" and "re-exported" meaningful.
 */

/** Analyses one synthetic module and returns its facts, as the scan would see it. */
function factsOf(source: string, file = "application/probe.ts") {
  return moduleFacts(source, file);
}

/**
 * Analyses a small synthetic tree, resolving exports across its files.
 *
 * Mirrors `scanTree` closely enough to exercise the fixpoint, without reading disk: the
 * engine and builder definitions are declared as the roots, so an alias chain is
 * resolved the same way it is in the real tree.
 */
function treeOf(inputs: readonly { readonly file: string; readonly source: string }[]) {
  const facts = inputs.map((input) => moduleFacts(input.source, input.file));

  return {
    engineNames: exportNamesOf(facts, ENGINE_MODULE, "simulate"),
    issuanceNames: exportNamesOf(facts, ISSUANCE_MODULE, "buildIssuanceReceipt"),
    facts,
  };
}

/** The engine calls found in the module at `file` of a synthetic tree. */
function engineCallsIn(tree: ReturnType<typeof treeOf>, file: string) {
  const facts = tree.facts.find((entry) => entry.from === file);

  expect(facts, `${file} is not in the tree`).toBeDefined();

  return engineCallSites(facts!, tree.engineNames);
}

describe("bypass 1: an aliased simulation import", () => {
  const SOURCE = [
    'import { simulate as runEngine } from "../../core/engine/simulate.js";',
    "export function go(input: unknown) {",
    "  return runEngine(input);",
    "}",
  ].join("\n");

  it("is seen as an engine call", () => {
    // The old matcher looked for `simulate(`, so `runEngine(` was invisible.
    expect(engineCallsIn(treeOf([{ file: "application/probe.ts", source: SOURCE }]), "application/probe.ts"))
      .toEqual([{ name: "runEngine", line: 3 }]);
  });

  it("is not treated as gated", () => {
    const facts = factsOf(SOURCE);

    expect(gateEvidence(facts).checks).toEqual([]);
  });

  it("fails the policy", () => {
    const scan = {
      files: ["application/probe.ts"],
      engineCallers: [
        { file: "application/probe.ts", calls: [{ name: "runEngine", line: 3 }], checks: [], discarded: [], gated: false },
      ],
      issuanceSites: [],
      builderReexports: [],
    };

    expect(violationsOf(scan)).toEqual(["application/probe.ts calls the engine with no gate check."]);
  });
});

describe("bypass 2: an aliased receipt-builder import", () => {
  const SOURCE = [
    'import { buildIssuanceReceipt as mint } from "../../application/build-receipt.js";',
    "export function go(fields: unknown) {",
    "  return mint(fields);",
    "}",
  ].join("\n");

  it("is seen as a mint site", () => {
    const tree = treeOf([{ file: "application/probe.ts", source: SOURCE }]);
    const facts = tree.facts[0]!;

    expect(issuanceCallSites(facts, tree.issuanceNames)).toEqual([{ name: "mint", line: 3 }]);
  });
});

describe("bypass 3: a re-exported builder", () => {
  const SOURCE = [
    'export { buildIssuanceReceipt as mint } from "../../application/build-receipt.js";',
  ].join("\n");

  it("is reported as a re-export", () => {
    // A re-export is not a call, so a call-site scan cannot see it — but it creates a
    // name through which a later file can mint without importing the builder.
    const tree = treeOf([{ file: "application/probe.ts", source: SOURCE }]);

    expect(reexportsOf(tree.facts[0]!, tree.issuanceNames)).toEqual([{ name: "mint", line: 0 }]);
  });

  it("fails the policy even though nothing is minted in that file", () => {
    const scan = {
      files: ["application/probe.ts"],
      engineCallers: [],
      issuanceSites: [],
      builderReexports: [{ file: "application/probe.ts", names: [{ name: "mint", line: 0 }] }],
    };

    expect(violationsOf(scan)).toEqual(["application/probe.ts re-exports the receipt builder as mint."]);
  });
});

describe("bypass 4: a comment that mentions the gate", () => {
  const SOURCE = [
    'import { simulate } from "../../core/engine/simulate.js";',
    "/** The gate is checked elsewhere; requireRun covers this path. */",
    "export function go(input: unknown) {",
    "  return simulate(input);",
    "}",
  ].join("\n");

  it("does not count as a gate check", () => {
    // The old matcher used `source.includes("requireRun")`, so this comment satisfied it
    // and the file passed with no gate at all.
    expect(gateEvidence(factsOf(SOURCE)).checks).toEqual([]);
  });
});

describe("bypass 5: a gate that is computed and discarded", () => {
  const DISCARDED = [
    'import { gateRun } from "./gate-run.js";',
    "export function go(input: unknown) {",
    "  const gate = gateRun(input);",
    "  return 1;",
    "}",
  ].join("\n");

  it("is recorded as discarded, not as a check", () => {
    const evidence = gateEvidence(factsOf(DISCARDED));

    expect(evidence.checks).toEqual([]);
    expect(evidence.discarded).toEqual([{ name: "gateRun", line: 3 }]);
  });

  it("fails the policy with a sentence that names the discarded gate", () => {
    const scan = {
      files: ["application/probe.ts"],
      engineCallers: [
        {
          file: "application/probe.ts",
          calls: [{ name: "simulate", line: 4 }],
          checks: [],
          discarded: [{ name: "gateRun", line: 3 }],
          gated: false,
        },
      ],
      issuanceSites: [],
      builderReexports: [],
    };

    expect(violationsOf(scan)).toEqual([
      "application/probe.ts computes a gate but discards it (gateRun at line 3), so it gates nothing.",
    ]);
  });

  it("counts a gate whose result is read as a check", () => {
    // The control that keeps the rule from being "no gate calls allowed": the same call,
    // with its result used, is a check.
    const used = [
      'import { gateRun } from "./gate-run.js";',
      "export function go(input: unknown) {",
      "  const gate = gateRun(input);",
      "  if (!gate.ok) return null;",
      "  return 1;",
      "}",
    ].join("\n");

    expect(gateEvidence(factsOf(used)).checks).toEqual([{ name: "gateRun(used)", line: 3 }]);
  });
});

describe("bypass 6: a new mint site reached through an alias chain", () => {
  const REPACKAGER = [
    'export { simulate as go } from "../../core/engine/simulate.js";',
  ].join("\n");
  const CALLER = [
    'import { go } from "./repackager.js";',
    "export function run(input: unknown) {",
    "  return go(input);",
    "}",
  ].join("\n");

  it("follows the re-export and sees the engine call in the caller", () => {
    // This is the case a path-suffix matcher cannot handle: the caller imports a module
    // that is not the engine and never names it.
    const tree = treeOf([
      { file: "application/repackager.ts", source: REPACKAGER },
      { file: "application/caller.ts", source: CALLER },
    ]);

    expect(engineCallsIn(tree, "application/caller.ts")).toEqual([{ name: "go", line: 3 }]);
  });
});

describe("legitimate code is not flagged", () => {
  const GATED = [
    'import { simulate } from "../../core/engine/simulate.js";',
    'import { requireRun } from "../../core/engine/gate/require-run.js";',
    "export function go(gate: unknown, input: unknown) {",
    "  requireRun(gate);",
    "  return simulate(input);",
    "}",
  ].join("\n");

  it("accepts an engine caller that checks a gate", () => {
    const facts = factsOf(GATED);

    expect(gateEvidence(facts).checks).toEqual([{ name: "requireRun", line: 4 }]);
    expect(gateEvidence(facts).discarded).toEqual([]);
  });

  it("does not mistake an unrelated import for the engine", () => {
    const source = [
      'import { simulate } from "./local-helper.js";',
      "export const x = simulate({});",
    ].join("\n");

    expect(engineCallsIn(treeOf([{ file: "application/probe.ts", source }]), "application/probe.ts")).toEqual([]);
  });

  it("does not mistake an unrelated gate helper for the real one", () => {
    // `requireRun` imported from somewhere else is not the gate. Treating any identifier
    // with that spelling as a check is how a naming trick passes a structural scan.
    const source = [
      'import { requireRun } from "./local-helper.js";',
      'import { simulate } from "../../core/engine/simulate.js";',
      "export function go(input: unknown) {",
      "  requireRun(input);",
      "  return simulate(input);",
      "}",
    ].join("\n");

    expect(gateEvidence(factsOf(source)).checks).toEqual([]);
  });
});
