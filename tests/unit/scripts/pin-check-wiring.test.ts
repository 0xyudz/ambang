import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, it, expect } from "vitest";

/**
 * M2: the pin guard is on the routine verification path, proved by running it.
 *
 * ## Why this file runs processes instead of calling the policy function
 *
 * `legacy-pin-policy.test.ts` proves `pinSetProblems` reports each kind of edit. That was
 * already true when the Stage C.1 review found the hole, and it stayed true while the hole
 * was open: a smuggled pin left all 244 files and 3,979 tests green, because the only
 * thing that read the *committed file* was a script nothing on the routine path ran.
 *
 * So the claim under test is not "the policy is correct". It is "the command a
 * contributor actually runs fails". That can only be tested by running the command, which
 * is why this file spawns `node scripts/check-pins.mjs` and `node scripts/check-guards.mjs`
 * as real processes against a real pin file.
 *
 * ## Why `check-guards.mjs` is spawned only twice
 *
 * It loads ESLint and TypeScript to lint its snippets, which costs several seconds per
 * run. Spawning it once per case starved the rest of the suite and pushed an unrelated
 * chain test past its 5-second budget. The control plus one failing case is enough to
 * prove the wiring; the remaining mutations go through `check-pins.mjs`, which is the same
 * function with a much cheaper process.
 *
 * ## How a mutated pin file is presented without touching the repository
 *
 * Each case builds a throwaway root containing a copy of `scripts/`, a copy of
 * `eslint.config.js`, and a pin file with the edit under test. The root is created inside
 * this repository's `node_modules/` so that `import "eslint"` and `import "typescript"`
 * resolve by walking up to the real `node_modules` - no junction, no `npm install`, and no
 * chance of a case quietly testing a different tree. The repository's own
 * `data/receipts/legacy-pins.json` is never written to.
 *
 * ## The control
 *
 * One case runs both scripts against an *unmodified* copy. Without it, a case that failed
 * for an unrelated reason - a missing file, a broken import - would read as "the guard
 * caught the edit".
 */

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const PIN_FILE = "data/receipts/legacy-pins.json";
const REVIEWED = JSON.parse(readFileSync(path.join(REPO, PIN_FILE), "utf8")) as {
  readonly schema: string;
  readonly pins: readonly { readonly resultId: string; readonly pin: string }[];
};

/** Where the throwaway roots live: inside `node_modules`, so module resolution walks up. */
const SANDBOX_PARENT = path.join(REPO, "node_modules", ".ambang-pin-wiring");

const created: string[] = [];

afterAll(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
  rmSync(SANDBOX_PARENT, { recursive: true, force: true });
});

/**
 * A throwaway repository root carrying `pinFile` at the pin path.
 *
 * `scripts/` and `eslint.config.js` are copied so the scripts under test are the real
 * ones, byte for byte, including `check-guards.mjs`'s own wiring.
 */
function rootWith(pinFile: unknown): string {
  mkdirSync(SANDBOX_PARENT, { recursive: true });
  const dir = mkdtempSync(path.join(SANDBOX_PARENT, "root-"));
  created.push(dir);

  cpSync(path.join(REPO, "scripts"), path.join(dir, "scripts"), { recursive: true });
  cpSync(path.join(REPO, "eslint.config.js"), path.join(dir, "eslint.config.js"));
  mkdirSync(path.join(dir, "data", "receipts"), { recursive: true });
  writeFileSync(path.join(dir, PIN_FILE), JSON.stringify(pinFile), "utf8");

  return dir;
}

/** Runs one of the two scripts in `dir` and returns its exit code and combined output. */
function runScript(dir: string, script: string): { code: number; output: string } {
  const result = spawnSync(process.execPath, [`scripts/${script}`], {
    cwd: dir,
    encoding: "utf8",
    timeout: 240_000,
  });

  return { code: result.status ?? -1, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

/** The reviewed pin file, as a mutable copy. */
function reviewedPins(): { schema: string; pins: { resultId: string; pin: string }[] } {
  return {
    schema: REVIEWED.schema,
    pins: REVIEWED.pins.map((entry) => ({ ...entry })),
  };
}

describe("the package scripts are wired to the pin guard", () => {
  it("runs the pin check before the suite, so `npm test` cannot pass on a dirty set", () => {
    const manifest = JSON.parse(readFileSync(path.join(REPO, "package.json"), "utf8")) as {
      readonly scripts?: Readonly<Record<string, string>>;
    };

    expect(manifest.scripts?.pretest).toBeDefined();
    expect(manifest.scripts?.pretest).toContain("check-pins.mjs");
  });

  it("keeps both commands runnable on their own", () => {
    // The guard must not exist only as a side effect of something else: a reviewer
    // checking the pin set without running the whole battery is the other half of M2.
    const manifest = JSON.parse(readFileSync(path.join(REPO, "package.json"), "utf8")) as {
      readonly scripts?: Readonly<Record<string, string>>;
    };

    expect(manifest.scripts?.["check:pins"]).toBe("node scripts/check-pins.mjs");
    expect(manifest.scripts?.["check:guards"]).toBe("node scripts/check-guards.mjs");
  });

  it("calls the pin check from check-guards, which the RUNBOOK battery runs", () => {
    // Static, so it cannot be satisfied by a coincidence in one output line: the guard
    // script must actually import the shared check and run it.
    const source = readFileSync(path.join(REPO, "scripts", "check-guards.mjs"), "utf8");

    expect(source).toContain('from "./lib/pin-set-check.mjs"');
    expect(source).toContain("checkPinSet(");
  });
});

describe("the committed pin set passes the routine workflow", () => {
  it("reports the reviewed set as frozen through both entry points", () => {
    // The control. Every failing case below is a mutation of this same input, so a case
    // that fails for an unrelated reason cannot be mistaken for a caught edit.
    const dir = rootWith(reviewedPins());

    const pins = runScript(dir, "check-pins.mjs");
    expect(pins.code, `check-pins rejected the reviewed set:\n${pins.output}`).toBe(0);
    expect(pins.output).toContain("append-only (P4)");

    const guards = runScript(dir, "check-guards.mjs");
    expect(guards.code, `check-guards rejected the reviewed set:\n${guards.output}`).toBe(0);
    expect(guards.output).toContain("pins-frozen");
    expect(guards.output).toContain("All 13 guards held");
  });
});

describe("a pin edit fails the routine workflow without a matching review", () => {
  it("fails check-guards - the command the RUNBOOK battery runs - on a CHANGED pin", () => {
    const pins = reviewedPins();
    pins.pins[0]!.pin = `sha256:${"b".repeat(64)}`;

    const { code, output } = runScript(rootWith(pins), "check-guards.mjs");

    expect(code, `check-guards accepted a changed pin:\n${output}`).toBe(1);
    expect(output).toContain("OPEN");
    expect(output).toContain("pins-frozen");
    expect(output).toContain("CHANGED");
    expect(output).toContain("guard(s) failed");
  });

  it("fails check-pins on a CHANGED pin", () => {
    const pins = reviewedPins();
    pins.pins[0]!.pin = `sha256:${"b".repeat(64)}`;
    const { code, output } = runScript(rootWith(pins), "check-pins.mjs");

    expect(code).toBe(1);
    expect(output).toContain("CHANGED");
  });

  it("fails check-pins when a pin is REMOVED", () => {
    const { code, output } = runScript(rootWith({ schema: REVIEWED.schema, pins: [] }), "check-pins.mjs");

    expect(code).toBe(1);
    expect(output).toContain("REMOVED");
  });

  it("fails check-pins when a pin is ADDED with no FROZEN_PINS amendment", () => {
    // The smuggled pin the Stage C.1 review used: a valid digest for a receipt nobody
    // reviewed, appended to the file, with the frozen list left alone.
    const pins = reviewedPins();
    pins.pins.push({ resultId: "smuggled", pin: `sha256:${"f".repeat(64)}` });
    const { code, output } = runScript(rootWith(pins), "check-pins.mjs");

    expect(code).toBe(1);
    expect(output).toContain("ADDED without amending FROZEN_PINS");
  });

  it("fails when the pin file is missing entirely, rather than skipping the check", () => {
    // An absent file must be a failed guard. "Nothing to compare" is not "nothing wrong".
    const dir = rootWith(reviewedPins());
    rmSync(path.join(dir, PIN_FILE));

    const { code, output } = runScript(dir, "check-pins.mjs");

    expect(code).toBe(1);
    expect(output).toContain("legacy-pins.json");
  });
});
