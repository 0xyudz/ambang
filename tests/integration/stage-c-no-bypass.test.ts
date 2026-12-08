import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import {
  ISSUANCE_SITES,
  UNGATED_ALLOWLIST,
  scanTree,
  staleAllowlistEntries,
  violationsOf,
} from "../../scripts/lib/no-bypass-rules.mjs";

/**
 * The structural no-bypass proof.
 *
 * ## Why a source scan, and not another behavioural test
 *
 * Every other Stage C test drives a surface that exists today. None of them can say
 * anything about the surface someone adds tomorrow. This file can: it parses the
 * production tree, resolves which names are the engine, and requires every engine caller
 * to check a gate unless it is on the allowlist with a stated reason. A new caller that
 * forgot the gate fails here even though no test was written for it — which is the only
 * kind of guarantee that survives the next commit.
 *
 * ## What changed after the Stage C review
 *
 * The first version matched substrings: it counted `simulate(` occurrences and looked for
 * the text `requireRun`. The review measured six ways past it, all of them naming tricks —
 * an aliased import, a re-export, a comment, a discarded gate. The analysis now runs on
 * the TypeScript AST and resolves *bindings*, so the questions are "does this name refer
 * to the engine" and "is this gate's result used", not "does this text appear".
 *
 * ## What this is still not
 *
 * Not a proof. It does not see a computed-key call (`mod["sim" + "ulate"]`), `eval`, or a
 * value reached through an object literal. `source-scan.mjs` states the full list, and
 * `stage-c-scan-controls.test.ts` measures the reach that does exist. The honest claim is
 * "no bypass of the shapes this analyzer understands", and the report must not upgrade it.
 */

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** The directories that contain production code. `tests/` is deliberately absent. */
const PRODUCTION_DIRS = ["core", "adapters", "application", "app/src", "scripts", "config"];

/** Every `.ts`, `.tsx` and `.mjs` file under the production directories. */
function productionFiles(): readonly string[] {
  const found: string[] = [];

  const walk = (relative: string): void => {
    for (const entry of readdirSync(path.join(ROOT, relative), { withFileTypes: true })) {
      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(child);
        continue;
      }
      if (/\.(ts|tsx|mjs)$/.test(entry.name)) found.push(child);
    }
  };

  for (const dir of PRODUCTION_DIRS) walk(dir);

  return found;
}

/** The scan of the real production tree, computed once. */
const scan = scanTree(
  productionFiles().map((file) => ({ file, source: readFileSync(path.join(ROOT, file), "utf8") })),
);

describe("the scan reaches the real tree", () => {
  it("finds the production tree, so an empty scan cannot pass", () => {
    expect(scan.files.length).toBeGreaterThan(100);
  });

  it("finds the engine callers the inventory recorded", () => {
    // A scan that silently stopped resolving would make every assertion below vacuous.
    // This is the check that the instrument is pointed at something.
    const callers = scan.engineCallers.map((caller) => caller.file);

    expect(callers).toContain("core/engine/stability/stability-row.ts");
    expect(callers).toContain("core/engine/rolling/outcomes.ts");
    expect(callers).toContain("application/run-simulation.ts");
    expect(callers).toContain("application/compare-venues.ts");
    expect(callers).toContain("application/compute-resolution-gap.ts");
    expect(callers).toContain("app/src/pages/judge-lab/check-hash.ts");
    expect(callers).toContain("app/src/pages/judge-lab/check-fee.ts");
    expect(callers).toContain("scripts/verify.mjs");
  });

  it("resolves the engine through the bundle, which the CLI loads dynamically", () => {
    // `verify.mjs` calls `engine.simulate(...)` on a namespace it got from a dynamic
    // import. A scan that only followed static imports would miss it entirely, and the
    // allowlist would then look like it existed for no reason.
    const cli = scan.engineCallers.find((caller) => caller.file === "scripts/verify.mjs");

    expect(cli?.calls.map((call) => call.name)).toContain("*.simulate");
  });
});

describe("no production engine call site is ungated", () => {
  it("has no violations", () => {
    expect(violationsOf(scan)).toEqual([]);
  });

  it("gates every caller that is not allowlisted", () => {
    const allowlist = new Set(UNGATED_ALLOWLIST.map((entry) => entry.file));
    const ungated = scan.engineCallers
      .filter((caller) => !allowlist.has(caller.file) && !caller.gated)
      .map((caller) => caller.file);

    expect(ungated).toEqual([]);
  });

  it("treats a computed-but-unused gate as no gate", () => {
    // The distinction the AST analysis exists to make. If this ever reports a gated
    // caller with a discarded gate, the `gated` flag has stopped meaning what it says.
    for (const caller of scan.engineCallers) {
      if (caller.discarded.length === 0) continue;

      expect(caller.gated, `${caller.file} discards a gate and is called gated`).toBe(false);
    }
  });
});

describe("the allowlist stays honest", () => {
  it("has no stale entries", () => {
    expect(staleAllowlistEntries(scan)).toEqual([]);
  });

  it("states a reason for every exemption", () => {
    for (const entry of UNGATED_ALLOWLIST) {
      expect(entry.why.length, `${entry.file} needs a stated reason`).toBeGreaterThan(20);
    }
  });

  it("allows no exemption for a file that mints a receipt", () => {
    // Issuance is the sharp end: an ungated file that builds a receipt could put a number
    // on screen with no classification behind it. Nothing may be exempt from that.
    const minting = new Set(scan.issuanceSites.map((site) => site.file));

    for (const entry of UNGATED_ALLOWLIST) {
      expect(minting.has(entry.file), `${entry.file} mints a receipt`).toBe(false);
    }
  });
});

describe("the two receipt-minting sites are both gated", () => {
  it("the set of issuance sites has not grown", () => {
    const found = scan.issuanceSites.map((site) => site.file).sort();

    expect(found).toEqual([...ISSUANCE_SITES].sort());
  });

  it("each one checks a gate", () => {
    for (const site of scan.issuanceSites) {
      expect(site.gated, `${site.file} mints with no gate check`).toBe(true);
    }
  });

  it("no file re-exports the builder", () => {
    // A re-export would let a third file mint without importing `build-receipt`, so it
    // would not appear in the issuance-site set at all. The definition itself is a local
    // export, not a re-export, so it does not appear here either.
    expect(scan.builderReexports).toEqual([]);
  });

  it("the engine bundle exposes no way to mint a receipt", () => {
    // `engine-entry.ts` is what the offline verifier loads. If it exported the issuance
    // builder, a script could mint a receipt from a hand-written authorization.
    const entry = readFileSync(path.join(ROOT, "application/engine-entry.ts"), "utf8");

    expect(entry).not.toMatch(/export\s*\{[^}]*buildIssuanceReceipt/);
  });
});
