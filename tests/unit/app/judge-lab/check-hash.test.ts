import { describe, it, expect } from "vitest";

import { HASH_CHECKS } from "../../../../app/src/pages/judge-lab/check-hash.js";
import { buildReceipt } from "../../../../application/build-receipt.js";
import { simulate } from "../../../../core/engine/simulate.js";
import { digestWith } from "../../../../core/hash/digest.js";
import { snapshotHashPayload } from "../../../../core/hash/snapshot-payload.js";
import { sha256 } from "../../../../core/hash/sha256.js";
import { CONFIG, CONTEXT, EMPTY_CONTEXT, TARGETS, brokenHasherContext } from "./fixture.js";

/**
 * Checks 5 and 6: the two hashes.
 *
 * ## Why the digests are pinned as literals
 *
 * Check 5's claim is that the file a judge can open hashes to the digest recorded
 * inside it. Writing that digest into the test is the only way to notice a change to
 * the committed snapshot *or* to the hash payload: if either moves, the literal stays
 * put and the row goes red. A test that recomputed both sides would pass on any
 * payload, including one that had quietly stopped covering a field.
 *
 * ## Why the broken hasher is the important case
 *
 * A green row proves nothing on its own — an implementation that returned `passed:
 * true` unconditionally would produce one. So both checks are also run against a
 * hasher that returns a fixed wrong digest, and must go red. That is the positive
 * control for the whole page.
 */

const [checkSnapshotHash, checkRecompute] = HASH_CHECKS;

const FIXED_ID = "judge-lab";
const FIXED_NOW = "1970-01-01T00:00:00.000Z";

/** The committed Raydium digest, from `data/index.json` and inside the file itself. */
const RAYDIUM_SNAPSHOT_HASH =
  "sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc";

async function run(check: (typeof HASH_CHECKS)[number], context = CONTEXT) {
  return check.run(context);
}

describe("the check list", () => {
  it("exposes exactly the two hash checks, in order", () => {
    expect(HASH_CHECKS.map((check) => check.id)).toEqual(["snapshot-hash", "recompute-hash"]);
  });

  it("names each claim and why it is worth running", () => {
    for (const check of HASH_CHECKS) {
      expect(check.name.length).toBeGreaterThan(0);
      expect(check.why.length).toBeGreaterThan(0);
    }
  });
});

describe("check 5, the snapshot hashes to its own recorded digest", () => {
  it("passes on the committed snapshot", async () => {
    const outcome = await run(checkSnapshotHash!);

    expect(outcome.passed).toBe(true);
  });

  it("recomputes the exact committed digest", async () => {
    // The literal, not the snapshot's own field: if the payload changed, the engine's
    // digest would move and this would fail while the file still agreed with itself.
    const target = TARGETS[0]!;

    expect(digestWith(sha256, snapshotHashPayload(target.snapshot))).toBe(RAYDIUM_SNAPSHOT_HASH);
    expect(target.snapshot.canonicalHash).toBe(RAYDIUM_SNAPSHOT_HASH);
  });

  it("shows both digests, shortened, so a reader can compare them", async () => {
    const outcome = await run(checkSnapshotHash!);

    expect(outcome.actual).toBe("sha256:cf751e6a738c…4e88fc");
    expect(outcome.expected).toBe("sha256:cf751e6a738c…4e88fc");
  });

  it("keeps the algorithm prefix, so a truncated hash still says what it is", async () => {
    const outcome = await run(checkSnapshotHash!);

    expect(outcome.actual.startsWith("sha256:")).toBe(true);
    expect(outcome.actual).toContain("…");
    expect(outcome.actual.length).toBeLessThan(RAYDIUM_SNAPSHOT_HASH.length);
  });

  it("prints both digests in full in the detail, where they can be checked", async () => {
    const outcome = await run(checkSnapshotHash!);

    expect(outcome.detail).toContain(RAYDIUM_SNAPSHOT_HASH);
    expect(outcome.detail.split(RAYDIUM_SNAPSHOT_HASH).length - 1).toBe(2);
  });

  it("names the pool and the date, so the row identifies its evidence", async () => {
    const outcome = await run(checkSnapshotHash!);

    expect(outcome.detail).toContain("SOL / USDC");
    expect(outcome.detail).toContain("raydium-clmm");
    expect(outcome.detail).toContain("2026-12-02");
  });

  it("goes red when the hasher is wrong, which is the positive control", async () => {
    const outcome = await run(checkSnapshotHash!, brokenHasherContext());

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).not.toBe(outcome.expected);
    expect(outcome.actual).toBe("sha256:000000000000…000000");
  });

  it("refuses to pass when there is no snapshot to check", async () => {
    const outcome = await run(checkSnapshotHash!, EMPTY_CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
    expect(outcome.detail).toContain("No committed snapshot");
  });
});

describe("check 6, recomputation reproduces the result hash", () => {
  it("passes on the committed snapshot", async () => {
    const outcome = await run(checkRecompute!);

    expect(outcome.passed).toBe(true);
  });

  it("produces the same digest as rebuilding the receipt directly", async () => {
    // The row goes through `verifyResult`; this rebuilds the receipt by hand. Both
    // must agree, which is what makes the row a check of the verify path rather than
    // a second implementation of it.
    const target = TARGETS[0]!;
    const output = simulate({
      pool: target.snapshot.pool,
      candles: target.snapshot.series.day,
      params: target.params,
      config: CONFIG,
      now: FIXED_NOW,
      resultId: FIXED_ID,
    });
    const receipt = buildReceipt({
      resultId: FIXED_ID,
      engineVersion: CONFIG.version,
      snapshotHash: target.snapshot.canonicalHash,
      pool: target.snapshot.pool.address,
      date: target.snapshot.fetchedAt.slice(0, 10),
      params: target.params,
      result: output,
      createdAt: FIXED_NOW,
      hasher: sha256,
    });
    const outcome = await run(checkRecompute!);

    expect(outcome.actual).toBe("sha256:2efa2c99accb…c7e893");
    expect(receipt.resultHash.startsWith("sha256:2efa2c99accb")).toBe(true);
  });

  it("is the same digest on a second run, so the row is reproducible", async () => {
    const first = await run(checkRecompute!);
    const second = await run(checkRecompute!);

    expect(second.actual).toBe(first.actual);
  });

  it("says it reproduced the hash exactly, rather than only that it matched", async () => {
    const outcome = await run(checkRecompute!);

    expect(outcome.detail).toContain("reproduced");
    expect(outcome.detail).toContain("exactly");
  });

  it("carries no disagreement note on a green row", async () => {
    const outcome = await run(checkRecompute!);

    expect(outcome.detail).not.toContain("disagreed");
  });

  it("goes red when the hasher is wrong, which is the positive control", async () => {
    const outcome = await run(checkRecompute!, brokenHasherContext());

    expect(outcome.passed).toBe(false);
  });

  it("names the failing dimension rather than printing two identical hashes", async () => {
    // A wrong hasher leaves the receipt self-consistent — both hashes move together —
    // so the result-hash pair agrees while the snapshot no longer does. The row used
    // to print that pair anyway, and a red row showing `X` expected `X` explains
    // nothing. It names the snapshot instead.
    const outcome = await run(checkRecompute!, brokenHasherContext());

    expect(outcome.actual).toBe("snapshot hash mismatch");
    expect(outcome.expected).toBe("a snapshot matching its recorded hash");
    expect(outcome.actual).not.toBe(outcome.expected);
  });

  it("says what disagreed when the hashes do not match", async () => {
    const outcome = await run(checkRecompute!, brokenHasherContext());

    expect(outcome.detail).toContain("Recomputation disagreed");
    expect(outcome.detail).toContain("canonicalHash");
  });

  it("refuses to pass when there is no snapshot to check", async () => {
    const outcome = await run(checkRecompute!, EMPTY_CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
    expect(outcome.detail).toContain("No committed snapshot");
  });
});

describe("the hashing is the engine's, not the browser's", () => {
  it("uses the synchronous hasher, so no check is async for its own sake", () => {
    // `Hasher` is `(input) => string`. If it were WebCrypto's `subtle.digest`, every
    // pure function that hashes would have to be async.
    expect(typeof sha256).toBe("function");
    expect(sha256("")).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("is the same function the CLI bundles, so the row and the terminal agree", () => {
    // Pinned against the FIPS vector for the empty string.
    expect(sha256("")).toBe(
      "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });
});

describe("the wording", () => {
  it("is English throughout, with no Indonesian surface text", async () => {
    const text: string[] = [];

    for (const check of HASH_CHECKS) {
      const outcome = await check.run(CONTEXT);
      text.push(check.name, check.why, outcome.actual, outcome.expected, outcome.detail);
    }

    const joined = text.join(" ").toLowerCase();

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah", "bukan", "jika"]) {
      expect(joined).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
