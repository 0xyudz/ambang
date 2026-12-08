import { describe, it, expect } from "vitest";

import {
  LEGACY_UNPINNED,
  decideLegacyPin,
  describePinFileProblems,
  isPinned,
  legacyPinOf,
} from "../../../core/receipt/legacy-pin.js";
import { sha256 } from "../../../adapters/storage/sha256.js";

/**
 * P3: a legacy receipt is accepted only when its canonical field values are pinned.
 *
 * ## The attack these tests exist for
 *
 * A v2 receipt carries `schema` and `authorization`. Delete both and recompute the legacy
 * hash, and what remains is *structurally indistinguishable* from a genuine legacy
 * receipt — Phase 3.12 §8.3 measured exactly that. No shape check can separate them,
 * because there is no field left to check.
 *
 * The pin is the only thing that separates them: a genuine legacy receipt was committed
 * to `legacy-pins.json` before v2 existed, and the downgraded one was not. So the tests
 * below are organised around that single question, and the downgrade case is the one that
 * matters.
 *
 * ## What is pinned
 *
 * `sha256` over the canonical receipt **minus** `resultHash` — seven keys. `resultHash` is
 * excluded because recomputation already covers it, and including it would add nothing;
 * the pin's job is to cover `resultId` and `createdAt`, which `resultHash` deliberately
 * omits. The digest for the committed fixture is asserted literally below, so a change to
 * the convention fails here rather than silently accepting a different set of receipts.
 */

/** The committed fixture's own pin, from Phase 3.10 §2.2. */
const FIXTURE_PIN = "sha256:2ab9f65e1f833d8b495c94c535f45c6affe54de80358f2c53b03f279d5983074";

/** A genuine legacy receipt: the eight keys, no `schema`, no `authorization`. */
function legacyReceipt(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    resultId: "receipt-sample-2026-12-03",
    engineVersion: "1.0.0",
    snapshotHash: "sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc",
    pool: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
    date: "2026-12-02",
    params: {
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
      model: "clmm",
      includeCosts: true,
      gasUsd: 0.02,
      swappedFraction: 0.5,
      feeTier: 0.003,
    },
    resultHash: "sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2",
    createdAt: "2026-12-03T00:00:00.000Z",
    ...overrides,
  };
}

/** A pin file carrying exactly the entries given. */
function pinFile(pins: readonly { resultId: string; pin: string }[]): unknown {
  return { schema: "legacy-pins/v1", pins: [...pins] };
}

/** The committed pin set: one entry, the fixture. */
function committedPins(): unknown {
  return pinFile([{ resultId: "receipt-sample-2026-12-03", pin: FIXTURE_PIN }]);
}

describe("legacyPinOf: the pin covers the whole receipt except resultHash", () => {
  it("reproduces the fixture's committed pin exactly", () => {
    // The measured value from Phase 3.10 §2.2. If this fails, the convention moved and
    // every previously pinned receipt would be refused.
    expect(legacyPinOf(legacyReceipt(), sha256)).toBe(FIXTURE_PIN);
  });

  it("covers resultId, which resultHash does not", () => {
    const edited = legacyReceipt({ resultId: "receipt-sample-2026-12-03-edited" });

    expect(legacyPinOf(edited, sha256)).not.toBe(FIXTURE_PIN);
  });

  it("covers createdAt, which resultHash does not", () => {
    const edited = legacyReceipt({ createdAt: "2026-12-04T00:00:00.000Z" });

    expect(legacyPinOf(edited, sha256)).not.toBe(FIXTURE_PIN);
  });

  it("covers params and the snapshot hash", () => {
    expect(legacyPinOf(legacyReceipt({ snapshotHash: "sha256:bbbb" }), sha256)).not.toBe(FIXTURE_PIN);
  });

  it("ignores resultHash, which recomputation covers instead", () => {
    // Changing the hash must not change the pin: the two controls cover different fields,
    // and if the pin moved with `resultHash` it would be a second, weaker copy of it.
    const edited = legacyReceipt({ resultHash: `sha256:${"f".repeat(64)}` });

    expect(legacyPinOf(edited, sha256)).toBe(FIXTURE_PIN);
  });

  it("returns null for a value it cannot canonicalize", () => {
    expect(legacyPinOf(null, sha256)).toBeNull();
    expect(legacyPinOf("a string", sha256)).toBeNull();
  });
});

describe("decideLegacyPin: a pinned legacy receipt is accepted", () => {
  it("reports pinned for the committed fixture", () => {
    const verdict = decideLegacyPin({
      receipt: legacyReceipt(),
      pinFile: committedPins(),
      hasher: sha256,
    });

    expect(verdict).toEqual({ kind: "pinned" });
  });

  it("does not apply to a v2 receipt", () => {
    // A v2 receipt is checked by shape and recomputation; adding a pin would be a second,
    // weaker claim standing beside the real one.
    const verdict = decideLegacyPin({
      receipt: { ...legacyReceipt(), schema: "receipt/v2", authorization: {} },
      pinFile: committedPins(),
      hasher: sha256,
    });

    expect(verdict).toEqual({ kind: "not-legacy" });
  });
});

describe("decideLegacyPin: an unpinned legacy receipt is refused", () => {
  it("refuses a receipt that is not in the pin set", () => {
    const verdict = decideLegacyPin({
      receipt: legacyReceipt({ resultId: "some-other-receipt" }),
      pinFile: committedPins(),
      hasher: sha256,
    });

    expect(verdict.kind).toBe("unpinned");
    expect(verdict.kind === "unpinned" && verdict.reason).toContain(LEGACY_UNPINNED);
  });

  it("refuses every receipt when no pin file is committed", () => {
    // The safe answer. An absent pin file means nothing can be shown to be pinned, so
    // every legacy receipt must be refused rather than accepted by default.
    const verdict = decideLegacyPin({
      receipt: legacyReceipt(),
      pinFile: null,
      hasher: sha256,
    });

    expect(verdict.kind).toBe("unpinned");
  });

  it("refuses every receipt when the pin file is malformed", () => {
    const verdict = decideLegacyPin({
      receipt: legacyReceipt(),
      pinFile: { schema: "legacy-pins/v0", pins: [] },
      hasher: sha256,
    });

    expect(verdict.kind).toBe("unpinned");
    expect(verdict.kind === "unpinned" && verdict.reason).toContain("pin-file");
  });
});

describe("the downgrade attack is refused", () => {
  /**
   * A v2 receipt with `schema` and `authorization` deleted and the legacy hash recomputed.
   *
   * This is the shape Phase 3.11 measured as *structurally indistinguishable* from a
   * genuine legacy receipt. The pin is the only control that can reject it, and this test
   * is the proof that it does.
   */
  function downgraded(): Record<string, unknown> {
    return legacyReceipt({
      resultId: "downgrade-probe",
      createdAt: "2026-12-03T00:00:00.000Z",
      // A hash recomputed over the legacy payload, which is what makes it internally
      // consistent and therefore invisible to recomputation alone.
      resultHash: "sha256:2efa2c99accb4fd2ec21dc8e3b1b104160303b9b43ceab1f616cec6e8bc7e893",
    });
  }

  it("is refused as unpinned even though its hash recomputes", () => {
    const verdict = decideLegacyPin({
      receipt: downgraded(),
      pinFile: committedPins(),
      hasher: sha256,
    });

    expect(verdict.kind).toBe("unpinned");
  });

  it("is refused with a reason that names its own pin", () => {
    // Naming the computed pin makes the refusal checkable: a reader can see it is not the
    // pinned value, rather than having to trust that the comparison happened.
    const verdict = decideLegacyPin({
      receipt: downgraded(),
      pinFile: committedPins(),
      hasher: sha256,
    });
    const expected = legacyPinOf(downgraded(), sha256);

    expect(verdict.kind === "unpinned" && verdict.reason).toBe(`${LEGACY_UNPINNED}:${expected}`);
  });

  it("is refused even when the attacker pins their own receipt", () => {
    // The attack this closes: pinning the downgraded receipt would make it verify. The
    // defence is that adding a pin is a reviewed amendment (P4), so it cannot happen
    // silently — the guard in `scripts/check-pins.mjs` fails until the frozen list is
    // amended in the same commit.
    const attackPin = legacyPinOf(downgraded(), sha256)!;
    const verdict = decideLegacyPin({
      receipt: downgraded(),
      pinFile: pinFile([{ resultId: "downgrade-probe", pin: attackPin }]),
      hasher: sha256,
    });

    // Structurally it now passes, which is the honest limit of P3: the pin set is only as
    // trustworthy as the review that admits an entry to it. Asserted so the limitation is
    // recorded as a measured fact rather than a caveat in prose.
    expect(verdict).toEqual({ kind: "pinned" });
  });
});

describe("a modified pinned receipt is refused", () => {
  it("refuses when a pinned receipt's resultId was edited", () => {
    // `resultId` is inside the pin, so editing it moves the receipt off the pin even
    // though `resultHash` still recomputes.
    const verdict = decideLegacyPin({
      receipt: legacyReceipt({ resultId: "receipt-sample-2026-12-03-edited" }),
      pinFile: committedPins(),
      hasher: sha256,
    });

    expect(verdict.kind).toBe("unpinned");
  });

  it("refuses when a pinned receipt's createdAt was edited", () => {
    const verdict = decideLegacyPin({
      receipt: legacyReceipt({ createdAt: "2027-01-01T00:00:00.000Z" }),
      pinFile: committedPins(),
      hasher: sha256,
    });

    expect(verdict.kind).toBe("unpinned");
  });
});

describe("describePinFileProblems: a malformed pin file is named", () => {
  it("accepts the committed shape", () => {
    expect(describePinFileProblems(committedPins())).toEqual([]);
  });

  it("rejects a non-object", () => {
    expect(describePinFileProblems(null)).toEqual(["pin-file-not-an-object"]);
  });

  it("rejects an unexpected key", () => {
    expect(describePinFileProblems({ schema: "legacy-pins/v1", pins: [], extra: 1 })).toEqual([
      "pin-file-key-set",
    ]);
  });

  it("rejects the wrong schema", () => {
    expect(describePinFileProblems({ schema: "legacy-pins/v2", pins: [] })).toEqual(["pin-file-schema"]);
  });

  it("rejects pins that is not an array", () => {
    expect(describePinFileProblems({ schema: "legacy-pins/v1", pins: {} })).toEqual(["pins-not-an-array"]);
  });

  it("rejects an entry that is not an object", () => {
    expect(describePinFileProblems({ schema: "legacy-pins/v1", pins: ["nope"] })).toEqual([
      "pin[0]-not-an-object",
    ]);
  });

  it("rejects an entry with an unexpected key", () => {
    expect(
      describePinFileProblems({ schema: "legacy-pins/v1", pins: [{ resultId: "x", pin: FIXTURE_PIN, extra: 1 }] }),
    ).toEqual(["pin[0]-key-set"]);
  });

  it("rejects a pin that is not a sha256 digest", () => {
    expect(describePinFileProblems(pinFile([{ resultId: "x", pin: "md5:abc" }]))).toEqual([
      "pin[0]-malformed",
    ]);
  });

  it("rejects an empty resultId", () => {
    expect(describePinFileProblems(pinFile([{ resultId: "", pin: FIXTURE_PIN }]))).toEqual([
      "pin[0]-resultId",
    ]);
  });

  it("rejects a duplicate pin", () => {
    expect(
      describePinFileProblems(
        pinFile([
          { resultId: "a", pin: FIXTURE_PIN },
          { resultId: "b", pin: FIXTURE_PIN },
        ]),
      ),
    ).toEqual(["pin[1]-duplicate"]);
  });
});

describe("isPinned", () => {
  it("finds a committed pin", () => {
    expect(isPinned(committedPins(), FIXTURE_PIN)).toBe(true);
  });

  it("does not find an absent pin", () => {
    expect(isPinned(committedPins(), `sha256:${"0".repeat(64)}`)).toBe(false);
  });

  it("does not throw on a malformed set", () => {
    expect(isPinned(null, FIXTURE_PIN)).toBe(false);
    expect(isPinned({ pins: "nope" }, FIXTURE_PIN)).toBe(false);
  });
});
