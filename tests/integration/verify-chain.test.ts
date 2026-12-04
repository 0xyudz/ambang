/**
 * Proves the chain path end to end: a local JSON-RPC server answers
 * `getTransaction` with a real memo, and `scripts/verify.mjs --signature` is
 * spawned against it.
 *
 * ## Why a real server rather than a stubbed `fetch`
 *
 * The unit tests in `tests/unit/scripts/memo-reader.test.ts` pin the
 * classifications, but they inject `fetch`. That leaves the one thing a judge
 * actually does — run the command with an RPC URL — untested: argv parsing, the
 * engine bundle's `parseMemoText`, the report, and the exit code all sit outside
 * the injected seam. This test starts an HTTP server on a loopback port and runs
 * the real command, so a break in any of those shows up here.
 *
 * ## Why the child is spawned asynchronously
 *
 * The first version used `spawnSync`, which blocks this process's event loop —
 * so the server running in it could never answer, and every case failed as a
 * timeout rather than as the assertion it was written for. The child and the
 * server have to make progress at the same time, which means `spawn` and an
 * awaited exit.
 *
 * ## Why the receipt is read from disk rather than built
 *
 * The receipt under test is the committed fixture, unmodified. Editing it to
 * make the memo match would test the edit, not the verifier.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";

import { describe, it, expect, beforeAll, afterAll } from "vitest";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const SAMPLE = "tests/fixtures/receipt-sample.json";
const SIGNATURE = "5".repeat(88);

type Receipt = {
  readonly resultId: string;
  readonly resultHash: string;
};

const RECEIPT = JSON.parse(
  readFileSync(new URL("../fixtures/receipt-sample.json", import.meta.url), "utf8"),
) as Receipt;

/** The memo the fixture's receipt would have been stamped with. */
const MEMO = `ambang:v1:${RECEIPT.resultId}:${RECEIPT.resultHash}`;

/** When the memo landed: an hour after the receipt was created. */
const LANDED_AT = Math.floor(Date.parse("2026-12-03T01:00:00.000Z") / 1000);

let server: ReturnType<typeof createServer>;
let rpcUrl = "";

beforeAll(async () => {
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += String(chunk);
    });
    request.on("end", () => {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: transactionFor(body) }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  rpcUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

/** The transaction the server returns, chosen by which signature was asked for. */
function transactionFor(body: string): unknown {
  const requested = (JSON.parse(body) as { params: readonly string[] }).params[0];

  if (requested === "unknown") return null;
  if (requested === "stranger") return withInstructions([{ program: "spl-memo", parsed: "gm" }]);
  if (requested === "wrong-hash") {
    return withInstructions([
      { program: "spl-memo", parsed: `ambang:v1:${RECEIPT.resultId}:sha256:${"0".repeat(64)}` },
    ]);
  }
  if (requested === "early") {
    return withInstructions(
      [{ program: "spl-memo", parsed: MEMO }],
      Math.floor(Date.parse("2026-12-01T00:00:00.000Z") / 1000),
    );
  }

  return withInstructions([{ program: "spl-memo", parsed: MEMO }]);
}

function withInstructions(instructions: readonly unknown[], blockTime = LANDED_AT) {
  return { slot: 372_891_004, blockTime, transaction: { message: { instructions } } };
}

/** Runs the real verifier and collects both streams, without blocking the server. */
async function verify(...extra: readonly string[]) {
  const child = spawn(process.execPath, ["scripts/verify.mjs", SAMPLE, ...extra], {
    cwd: REPO,
    env: { ...process.env },
  });

  let output = "";
  child.stdout.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr.on("data", (chunk) => {
    output += String(chunk);
  });

  const status = await new Promise<number | null>((resolve) => {
    child.on("close", resolve);
  });

  return { status, output };
}

describe("the chain check, end to end", () => {
  it("agrees with a memo that matches and landed after the receipt", async () => {
    const { status, output } = await verify("--signature", SIGNATURE, "--rpc", rpcUrl);

    expect(output).toContain("CHAIN MATCH");
    expect(output).toContain(MEMO);
    expect(output).toContain("372891004");
    expect(status).toBe(0);
  });

  it("still prints the offline verdict alongside the chain verdict", async () => {
    // Two questions, two answers. A matching chain must not hide the
    // recomputation, and vice versa.
    const { output } = await verify("--signature", SIGNATURE, "--rpc", rpcUrl);

    expect(output).toContain("MATCH");
    expect(output).toContain("resultHash");
  });

  it("fails when the memo names a different hash", async () => {
    const { status, output } = await verify("--signature", "wrong-hash", "--rpc", rpcUrl);

    expect(output).toContain("CHAIN MISMATCH");
    expect(status).toBe(1);
  });

  it("fails when the memo landed before the receipt was created", async () => {
    // The copied-signature case: right hash, stamped first.
    const { status, output } = await verify("--signature", "early", "--rpc", rpcUrl);

    expect(output).toContain("before the receipt's createdAt");
    expect(status).toBe(1);
  });

  it("fails when the transaction carries someone else's memo", async () => {
    const { status, output } = await verify("--signature", "stranger", "--rpc", rpcUrl);

    expect(output).toContain("no Ambang memo");
    expect(status).toBe(1);
  });

  it("cannot decide when the cluster has never seen the signature", async () => {
    // Exit 3, not 1: nothing was contradicted.
    const { status, output } = await verify("--signature", "unknown", "--rpc", rpcUrl);

    expect(output).toContain("UNDECIDED");
    expect(status).toBe(3);
  });

  it("cannot decide when no RPC endpoint is configured at all", async () => {
    // A bare `--signature` with no `--rpc` and no SOLANA_RPC_URL in the env.
    const child = spawn(
      process.execPath,
      ["scripts/verify.mjs", SAMPLE, "--signature", SIGNATURE],
      { cwd: REPO, env: { ...process.env, SOLANA_RPC_URL: "" } },
    );

    let output = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    const status = await new Promise<number | null>((resolve) => {
      child.on("close", resolve);
    });

    expect(output).toContain("no RPC endpoint");
    expect(status).toBe(3);
  });
});
