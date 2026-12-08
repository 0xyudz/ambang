import { describe, it, expect } from "vitest";

import {
  ENGINE_MODULE,
  engineCallSites,
  exportNamesOf,
  gateEvidence,
  moduleFacts,
} from "../../scripts/lib/source-scan.mjs";
import { violationsOf } from "../../scripts/lib/no-bypass-rules.mjs";

/**
 * The granularity limits of the structural scan, measured rather than described.
 *
 * ## Why these tests assert that the scan *passes*
 *
 * Every other test in this repository asserts that a guard catches something. These assert
 * the opposite, and that is the point. The Stage C.1 independent review found that
 * `docs/threat-model.md` claimed more than the analyzer delivers: gate evidence is credited
 * **per file, not per call expression**, and neither ordering nor control-flow reachability
 * is modelled. A document saying so is worth little if nobody measures it, and the next
 * reader will assume the scanner is stronger than it is.
 *
 * So each case below is a shape that **is not caught**, asserted as `violations = []`. If a
 * future change makes the analyzer catch one, these tests fail - and the correct response is
 * to delete the case and narrow the corresponding paragraph in `docs/threat-model.md` §8,
 * not to weaken the analyzer.
 *
 * ## The control
 *
 * A file that discards its gate entirely **is** caught. Without that case, a scan that
 * reported every file clean - a broken instrument - would pass this whole file.
 */

/** Analyses one synthetic module against the engine's real export names. */
function scanOf(source: string, file = "application/probe.ts") {
  const facts = moduleFacts(source, file);
  const names = exportNamesOf([facts], ENGINE_MODULE, "simulate");
  const gate = gateEvidence(facts, [facts]);

  return {
    calls: engineCallSites(facts, names),
    checks: gate.checks,
    discarded: gate.discarded,
    gated: gate.checks.length > 0 && gate.discarded.length === 0,
    violations: violationsOf({
      files: [file],
      engineCallers: [
        {
          file,
          calls: engineCallSites(facts, names),
          checks: gate.checks,
          discarded: gate.discarded,
          gated: gate.checks.length > 0 && gate.discarded.length === 0,
        },
      ],
      issuanceSites: [],
      builderReexports: [],
    }),
  };
}

/** An import block every case starts with, so a call is a call to the real engine. */
const IMPORTS = [
  'import { simulate } from "../../core/engine/simulate.js";',
  'import { gateRun } from "../../application/gate-run.js";',
];

describe("control: a discarded gate is caught", () => {
  it("reports the file as ungated when the gate is never referenced", () => {
    // The instrument works. Everything below this is a limit of what it works on.
    const result = scanOf(
      [...IMPORTS, "export function go(input: unknown) {", "  const gate = gateRun(input);", "  return simulate(input);", "}"].join("\n"),
    );

    expect(result.gated).toBe(false);
    expect(result.violations).toEqual([
      "application/probe.ts computes a gate but discards it (gateRun at line 4), so it gates nothing.",
    ]);
  });
});

describe("limit 1: gate evidence is credited per file, not per call expression", () => {
  it("accepts a file with one gate and two engine calls", () => {
    // The second call is credited by the first call's gate. The threat model states the
    // guarantee as a property of the file, which is exactly what this measures.
    const result = scanOf(
      [
        ...IMPORTS,
        "export function go(gate: unknown, a: unknown, b: unknown) {",
        "  requireRunFrom(gate);",
        "  const first = simulate(a);",
        "  return [first, simulate(b)];",
        "}",
        'import { requireRun as requireRunFrom } from "../../core/engine/gate/require-run.js";',
      ].join("\n"),
    );

    expect(result.calls).toHaveLength(2);
    expect(result.gated).toBe(true);
    expect(result.violations).toEqual([]);
  });
});

describe("limit 2: ordering is not modelled", () => {
  it("accepts a gate that appears after the engine call", () => {
    // The gate is textually present and its result is used. Whether it runs *before* the
    // engine is a question the analyzer does not ask.
    const result = scanOf(
      [
        ...IMPORTS,
        "export function go(input: unknown) {",
        "  const first = simulate(input);",
        "  const gate = gateRun(input);",
        "  if (!gate.ok) throw new Error(gate.reason);",
        "  return first;",
        "}",
      ].join("\n"),
    );

    expect(result.calls).toHaveLength(1);
    expect(result.gated).toBe(true);
    expect(result.violations).toEqual([]);
  });
});

describe("limit 3: control-flow reachability is not modelled", () => {
  it("accepts a gate that can never run", () => {
    // `if (false)` is unreachable, but the gate is syntactically present and referenced.
    // Reachability analysis is not part of this instrument and the threat model says so.
    const result = scanOf(
      [
        ...IMPORTS,
        "export function go(input: unknown) {",
        "  if (false) {",
        "    const gate = gateRun(input);",
        "    if (!gate.ok) throw new Error(gate.reason);",
        "  }",
        "  return simulate(input);",
        "}",
      ].join("\n"),
    );

    expect(result.calls).toHaveLength(1);
    expect(result.gated).toBe(true);
    expect(result.violations).toEqual([]);
  });
});

describe("limit 4: a gate stored rather than tested still counts", () => {
  it("accepts a gate placed in an object property", () => {
    const result = scanOf(
      [
        ...IMPORTS,
        "export function go(input: unknown) {",
        "  const box = { gate: gateRun(input) };",
        "  return [simulate(input), box];",
        "}",
      ].join("\n"),
    );

    expect(result.gated).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it("accepts a gate placed in an array", () => {
    const result = scanOf(
      [
        ...IMPORTS,
        "export function go(input: unknown) {",
        "  const gates = [gateRun(input)];",
        "  return [simulate(input), gates];",
        "}",
      ].join("\n"),
    );

    expect(result.gated).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it("accepts a gate passed as an argument", () => {
    const result = scanOf(
      [
        ...IMPORTS,
        "export function sink(value: unknown) { return value; }",
        "export function go(input: unknown) {",
        "  sink(gateRun(input));",
        "  return simulate(input);",
        "}",
      ].join("\n"),
    );

    expect(result.gated).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it("accepts a gate discarded through `void`, which defeats the discarded-gate check", () => {
    // The control above catches an unreferenced gate. `void gate` references it, so the
    // analyzer reads the gate as used. This is the sharpest of the granularity limits.
    const result = scanOf(
      [
        ...IMPORTS,
        "export function go(input: unknown) {",
        "  const gate = gateRun(input);",
        "  void gate;",
        "  return simulate(input);",
        "}",
      ].join("\n"),
    );

    expect(result.discarded).toEqual([]);
    expect(result.gated).toBe(true);
    expect(result.violations).toEqual([]);
  });
});

describe("limit 5: a gate computed in a different function still credits the file", () => {
  it("accepts a file whose gate and engine call live in separate functions", () => {
    // The strongest form of per-file credit: nothing connects the two functions. A reader
    // would have to trace whether `go` is ever called with the result of `check`, and the
    // analyzer does not trace call graphs at all.
    const result = scanOf(
      [
        ...IMPORTS,
        "export function check(input: unknown) {",
        "  const gate = gateRun(input);",
        "  if (!gate.ok) return null;",
        "  return gate;",
        "}",
        "export function go(input: unknown) {",
        "  return simulate(input);",
        "}",
      ].join("\n"),
    );

    expect(result.calls).toHaveLength(1);
    expect(result.gated).toBe(true);
    expect(result.violations).toEqual([]);
  });
});
