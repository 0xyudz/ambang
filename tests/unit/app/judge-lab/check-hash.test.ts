import { describe, it, expect } from "vitest";

import { HASH_CHECKS } from "../../../../app/src/pages/judge-lab/check-hash.js";
import { digestWith } from "../../../../core/hash/digest.js";
import { snapshotHashPayload } from "../../../../core/hash/snapshot-payload.js";
import { sha256 } from "../../../../core/hash/sha256.js";
import {
  CONTEXT,
  EMPTY_CONTEXT,
  TARGETS,
  brokenHasherContext,
  grantingContext,
} from "./fixture.js";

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
 * ## Why check 6 is tested twice, with two gates
 *
 * The row is an **issuance** site (Phase 3.12 §3.2), and issuance requires an
 * `Authorization`. Two behaviours therefore matter:
 *
 * 1. With the gate the product computes, the row must report **cannot run** and name the
 *    rule. A row that issued a receipt anyway would put a number on screen beside a
 *    claim nobody checked.
 * 2. With a gate `classify` actually granted, the row must issue, replay, and agree.
 *    Without this case, a row that refused unconditionally would look correct.
 *
 * ## Why the broken hasher is the important control
 *
 * A green row proves nothing on its own — an implementation that returned `passed:
 * true` unconditionally would produce one. So the granting context is also run with a
 * hasher that returns a fixed wrong digest, and must go red on check 5.
 *
 * ## Where the clock is tested now
 *
 * The row no longer asks a port for an authorization, so there is no port to observe.
 * The gate is computed by `gateRun` from `deps.now()` in `run-simulation.ts` and from
 * `trustedNow()` in the page, and both are asserted where they are computed:
 * `tests/integration/run-simulation.test.ts` pins `authorization.classifiedAsOf` to the
 * injected clock, and `tests/unit/engine/gate/require-run.test.ts` covers the boundary.
 * The clock this row still uses is `context.now()` for `createdAt`, which is a receipt
 * field outside the hash and therefore cannot be asserted from a `CheckOutcome`.
 */

const [checkSnapshotHash, checkRecompute] = HASH_CHECKS;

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

describe("check 6 refuses to issue without a classification", () => {
  it("reports cannot run, with no hash to show", async () => {
    const outcome = await run(checkRecompute!, CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
  });

  it("names the rule that blocked it", async () => {
    const outcome = await run(checkRecompute!, CONTEXT);

    expect(outcome.detail).toContain("R01");
  });

  it("says no receipt is minted without a classification", async () => {
    const outcome = await run(checkRecompute!, CONTEXT);

    expect(outcome.detail).toContain("No receipt is minted without a classification");
  });

  it("names the pool it refused for, so the row is not a bare refusal", async () => {
    const outcome = await run(checkRecompute!, CONTEXT);

    expect(outcome.detail).toContain("SOL / USDC");
  });

  it("refuses a gate that was granted for a different pool's run", async () => {
    // The gate travels with the target, so a context built by hand can pair a target
    // with a gate that is not its own. The row does not re-classify — it cannot, that
    // is the page's job — but the *issuance* still refuses, because `requireRun` is what
    // supplies the authorization and a refused gate has none to supply.
    const [target, ...rest] = TARGETS;
    const outcome = await run(checkRecompute!, {
      ...CONTEXT,
      targets: [{ ...target!, gate: { ok: false, rule: "R04", reason: "registry-entry-absent" } }, ...rest],
    });

    expect(outcome.passed).toBe(false);
    expect(outcome.detail).toContain("R04");
  });

  it("refuses to pass when there is no snapshot to check", async () => {
    const outcome = await run(checkRecompute!, EMPTY_CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.actual).toBe("—");
    expect(outcome.detail).toContain("No committed snapshot");
  });
});

describe("check 6 issues and replays when a classification is supplied", () => {
  it("passes, because issuance and replay agree", async () => {
    const outcome = await run(checkRecompute!, grantingContext());

    expect(outcome.passed).toBe(true);
  });

  it("reports a v2 hash rather than a legacy one", async () => {
    // The authorization is in the payload, so the hash differs from the legacy
    // receipt's. A row that printed the legacy hash would be hashing the wrong shape.
    const outcome = await run(checkRecompute!, grantingContext());

    expect(outcome.actual).not.toBe(
      "sha256:c7ade67efc05…bbd5b2",
    );
  });

  it("names the mechanism it was authorized under, so the row says why it ran", async () => {
    const outcome = await run(checkRecompute!, grantingContext());

    expect(outcome.detail).toContain("raydium:poolstate-clmm");
  });

  it("says it issued and replayed, rather than only that it matched", async () => {
    const outcome = await run(checkRecompute!, grantingContext());

    expect(outcome.detail).toContain("Issuing and replaying");
    expect(outcome.detail).toContain("exactly");
  });

  it("is the same digest on a second run, so the row is reproducible", async () => {
    const first = await run(checkRecompute!, grantingContext());
    const second = await run(checkRecompute!, grantingContext());

    expect(second.actual).toBe(first.actual);
  });

  it("cannot detect a wrong hasher on its own, because both sides move together", async () => {
    // This row issues a receipt and replays it with the same hasher, so a wrong
    // hasher moves both hashes identically and they still agree. The row's claim is
    // therefore "issuance and replay agree", not "the hash is correct" — check 5 is
    // what catches a wrong hasher, and this test records the limit rather than
    // pretending the row is a stronger control than it is.
    const outcome = await run(checkRecompute!, {
      ...grantingContext(),
      hasher: () => "sha256:0000000000000000000000000000000000000000000000000000000000000000",
    });

    expect(outcome.passed).toBe(true);
    expect(outcome.detail).toContain("Issuing and replaying");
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
      for (const context of [CONTEXT, grantingContext()]) {
        const outcome = await check.run(context);
        text.push(check.name, check.why, outcome.actual, outcome.expected, outcome.detail);
      }
    }

    const joined = text.join(" ").toLowerCase();

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah", "bukan", "jika"]) {
      expect(joined).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
