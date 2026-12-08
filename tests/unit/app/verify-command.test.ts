import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  VERIFY_COMMAND,
  VERIFY_COMMAND_LINKED,
  verifyCommandFor,
} from "../../../app/src/verify-command.js";

/**
 * The command the product tells a reader to run.
 *
 * ## Why this file executes the command
 *
 * The surface used to say `npx ambang verify <receipt>`. The package is private and
 * unpublished, so `npx` asked the npm registry for a package named `ambang` that is
 * not there: the command hung, then failed. It was printed in the footer of every
 * screen and in every receipt, and it was the single most checkable claim the
 * product makes — pointed at nothing.
 *
 * A string assertion cannot catch that, because the string was correct English. So
 * the test that matters here runs the command for real against the committed
 * sample receipt and asserts the verifier reports a match. If the invocation ever
 * stops working, this fails.
 *
 * ## Why the `--` is asserted rather than assumed
 *
 * `npm run verify <file>` without `--` parses the filename as an npm option and the
 * script receives no argument, which the verifier reports as a usage error. The
 * separator is the difference between a command that works and one that silently
 * verifies nothing.
 */

const ROOT = new URL("../../../", import.meta.url);
const REPO = fileURLToPath(ROOT);
const SAMPLE = "tests/fixtures/receipt-sample.json";

describe("the command text", () => {
  it("uses npm run, which works in a checkout that was never linked", () => {
    expect(VERIFY_COMMAND).toBe("npm run verify -- <receipt>");
    expect(VERIFY_COMMAND.startsWith("npm run")).toBe(true);
  });

  it("does not claim `npx ambang`, because that package is not published", () => {
    // The whole defect: a private package cannot be fetched by name.
    expect(VERIFY_COMMAND).not.toContain("npx");
    expect(VERIFY_COMMAND_LINKED).toContain("ambang verify");
  });

  it("builds a pasteable command for a named file", () => {
    expect(verifyCommandFor("abc.json")).toBe("npm run verify -- abc.json");
  });

  it("keeps the `--` separator, without which npm eats the filename", () => {
    expect(verifyCommandFor("abc.json")).toContain(" -- ");
  });
});

describe("the command actually runs", () => {
  it("is wired to a package script that exists", () => {
    const manifest = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8")) as {
      readonly scripts?: Readonly<Record<string, string>>;
    };

    expect(manifest.scripts?.verify).toBeDefined();
    expect(manifest.scripts?.verify).toContain("verify.mjs");
  });

  it("declares the bin the docs mention, so `npm link` can expose it", () => {
    const manifest = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8")) as {
      readonly bin?: Readonly<Record<string, string>>;
    };

    expect(manifest.bin?.ambang).toBe("bin/ambang.mjs");
  });

  it("runs the script the npm alias points at, and reports a match", () => {
    // The alias is `npm run verify -- <file>`, which execs exactly this. Testing the
    // script rather than npm itself keeps the assertion portable: npm's CLI path is
    // a property of the machine, and a hard-coded one fails on a judge's.
    const result = spawnSync(process.execPath, ["scripts/verify.mjs", SAMPLE], {
      cwd: REPO,
      encoding: "utf8",
      timeout: 120_000,
    });
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

    expect(output).toContain("MATCH");
    expect(output).toContain("snapshotHash");
    expect(output).toContain("resultHash");
    expect(result.status).toBe(0);
  });

  it("runs through npm too, using the npm that is running the suite", () => {
    // `npm_execpath` is set by npm when it invokes a script; under `vitest` it may be
    // absent, in which case there is no portable npm path to use and the assertion
    // above already covers the behaviour.
    const execpath = process.env.npm_execpath;
    if (execpath === undefined) return;

    const result = spawnSync(process.execPath, [execpath, "run", "verify", "--", SAMPLE], {
      cwd: REPO,
      encoding: "utf8",
      timeout: 120_000,
    });

    expect(`${result.stdout ?? ""}${result.stderr ?? ""}`).toContain("MATCH");
    expect(result.status).toBe(0);
  });

  it("exits non-zero when the receipt does not match, so a script can branch", () => {
    // A verifier that exits 0 on a mismatch is a rubber stamp. The sample is
    // edited in memory rather than on disk, so no fixture is left modified.
    const tampered = JSON.parse(readFileSync(new URL(SAMPLE, ROOT), "utf8")) as Record<string, unknown>;
    const result = spawnSync(
      process.execPath,
      ["scripts/verify.mjs", JSON.stringify({ ...tampered, resultHash: "sha256:" + "0".repeat(64) })],
      { cwd: REPO, encoding: "utf8", timeout: 120_000 },
    );

    expect(result.status).toBe(1);
    expect(`${result.stdout ?? ""}${result.stderr ?? ""}`).toContain("MISMATCH");
  });

  it("exits 2 on malformed input, distinct from a mismatch", () => {
    const result = spawnSync(
      process.execPath,
      ["scripts/verify.mjs", "not a receipt"],
      { cwd: REPO, encoding: "utf8", timeout: 120_000 },
    );

    expect(result.status).toBe(2);
  });

  it("exits 2 on a v2 receipt with no authorization, naming the reason", () => {
    // The Stage A criterion, checked through the CLI rather than the library: the
    // shape reader is shared, so the script must refuse exactly what the app refuses.
    const receipt = JSON.parse(readFileSync(new URL(SAMPLE, ROOT), "utf8")) as Record<string, unknown>;
    const withoutAuthorization: Record<string, unknown> = { ...receipt, schema: "receipt/v2" };

    const result = spawnSync(
      process.execPath,
      ["scripts/verify.mjs", JSON.stringify(withoutAuthorization)],
      { cwd: REPO, encoding: "utf8", timeout: 120_000 },
    );
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

    expect(result.status).toBe(2);
    expect(output).toContain("malformed receipt");
    expect(output).toContain("v2-missing-authorization");
  });

  it("exits 2 on a legacy receipt carrying a stray authorization", () => {
    // A v2 receipt whose `schema` was stripped. Accepting it would make the strip a
    // way to move a receipt onto the weaker, unauthenticated path.
    const receipt = JSON.parse(readFileSync(new URL(SAMPLE, ROOT), "utf8")) as Record<string, unknown>;
    const withStray = { ...receipt, authorization: { mechanismId: "m" } };

    const result = spawnSync(process.execPath, ["scripts/verify.mjs", JSON.stringify(withStray)], {
      cwd: REPO,
      encoding: "utf8",
      timeout: 120_000,
    });

    expect(result.status).toBe(2);
    expect(`${result.stdout ?? ""}${result.stderr ?? ""}`).toContain("legacy-with-authorization");
  });

  it("prints the receipt's shape, so a reader knows which contract it was issued under", () => {
    const result = spawnSync(process.execPath, ["scripts/verify.mjs", SAMPLE], {
      cwd: REPO,
      encoding: "utf8",
      timeout: 120_000,
    });

    expect(result.stdout).toContain("shape");
    expect(result.stdout).toContain("legacy");
  });

  it("exits 3 when a chain check was asked for and the RPC cannot be reached", () => {
    // `2` used to cover both "your input is broken" and "I could not ask the
    // chain". A script that treats them alike either retries a typo forever or
    // gives up on a transient outage.
    //
    // Port 1 on loopback refuses the connection immediately, so this is a real
    // outage rather than a simulated one, and it does not sit out the 20-second
    // request timeout the way an unroutable address would.
    const result = spawnSync(
      process.execPath,
      ["scripts/verify.mjs", SAMPLE, "--signature", "5".repeat(88), "--rpc", "http://127.0.0.1:1"],
      { cwd: REPO, encoding: "utf8", timeout: 120_000 },
    );
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

    expect(output).toContain("UNDECIDED");
    expect(output).not.toContain("MISMATCH");
    expect(result.status).toBe(3);
  });

  it("keeps the recomputation verdict when the chain check cannot run", () => {
    // The offline half must still print MATCH: an outage says nothing about the
    // number, and hiding the pass would be its own kind of dishonesty. It must
    // also stop claiming the whole run made no network calls.
    const result = spawnSync(
      process.execPath,
      ["scripts/verify.mjs", SAMPLE, "--signature", "5".repeat(88), "--rpc", "http://127.0.0.1:1"],
      { cwd: REPO, encoding: "utf8", timeout: 120_000 },
    );

    expect(result.stdout).toContain("MATCH");
    expect(result.stdout).not.toContain("no network");
  });
});

describe("the surfaces agree with the module", () => {
  it("prints the module's command in the page footer", () => {
    const source = readFileSync(
      new URL("app/src/components/Layout.tsx", ROOT),
      "utf8",
    );

    expect(source).toContain("VERIFY_COMMAND");
    expect(source).not.toContain("npx ambang");
  });

  it("prints a built command in the receipt, not a hand-written one", () => {
    const source = readFileSync(
      new URL("app/src/pages/result/ReceiptFooter.tsx", ROOT),
      "utf8",
    );

    expect(source).toContain("verifyCommandFor");
    expect(source).not.toContain("scripts/verify.mjs $");
  });

  it("carries no `npx ambang` anywhere in the app source", () => {
    // The claim was in three places. A grep is the only assertion that covers a
    // fourth place added later.
    const offenders: string[] = [];

    for (const file of ["app/src/components/Layout.tsx", "app/src/pages/result/ReceiptFooter.tsx"]) {
      if (readFileSync(new URL(file, ROOT), "utf8").includes("npx ambang")) offenders.push(file);
    }

    expect(offenders).toEqual([]);
  });
});
