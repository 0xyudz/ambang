import { describe, it, expect } from "vitest";

import {
  FROZEN_PINS,
  FROZEN_SCHEMA,
  describePinSetProblems,
  pinSetIsFrozen,
  pinSetProblems,
} from "../../../scripts/lib/legacy-pin-policy.mjs";

/**
 * P4: the pin set is append-only and frozen.
 *
 * ## What these tests are for
 *
 * `scripts/check-pins.mjs` is the CI entry point, and a guard that has never been shown
 * to fail is a guard nobody knows the shape of. Each case below is a specific edit a
 * careless or hostile commit could make to `data/receipts/legacy-pins.json`, and each
 * must be reported.
 *
 * ## What they do not prove
 *
 * That the file cannot be edited. Both the pin file and the frozen list live in this
 * repository, so an author who edits both passes. The guard makes the edit *visible*, not
 * impossible — see the header of `legacy-pin-policy.mjs`. Nothing here is a signature.
 */

/** The reviewed pin set, as the committed file carries it. */
function committed(): { schema: string; pins: { resultId: string; pin: string }[] } {
  return {
    schema: FROZEN_SCHEMA,
    pins: FROZEN_PINS.map((entry) => ({ ...entry })),
  };
}

describe("the committed pin set is frozen", () => {
  it("accepts the reviewed set", () => {
    expect(pinSetIsFrozen(committed())).toBe(true);
  });

  it("holds exactly the fixture pin", () => {
    // The one pin this repository ships. Named rather than counted so a change to it is
    // a change to this line.
    expect(FROZEN_PINS).toEqual([
      {
        resultId: "receipt-sample-2026-12-03",
        pin: "sha256:2ab9f65e1f833d8b495c94c535f45c6affe54de80358f2c53b03f279d5983074",
      },
    ]);
  });
});

describe("a removed pin fails the guard", () => {
  it("reports the removal", () => {
    const removed = { schema: FROZEN_SCHEMA, pins: [] };
    const problems = pinSetProblems(removed);

    expect(problems.removed).toEqual(["receipt-sample-2026-12-03"]);
    expect(pinSetIsFrozen(removed)).toBe(false);
  });

  it("says the set is append-only", () => {
    const sentences = describePinSetProblems(pinSetProblems({ schema: FROZEN_SCHEMA, pins: [] }));

    expect(sentences).toEqual([
      "pin for receipt-sample-2026-12-03 was REMOVED. The set is append-only (P4).",
    ]);
  });
});

describe("a mutated pin fails the guard", () => {
  it("reports the change", () => {
    const mutated = committed();
    mutated.pins[0]!.pin = `sha256:${"b".repeat(64)}`;
    const problems = pinSetProblems(mutated);

    expect(problems.changed).toEqual(["receipt-sample-2026-12-03"]);
    expect(pinSetIsFrozen(mutated)).toBe(false);
  });

  it("distinguishes a change from a removal", () => {
    // The two need different sentences: a removed pin is an unsupported operation, a
    // changed one is a tampered expectation.
    const mutated = committed();
    mutated.pins[0]!.pin = `sha256:${"b".repeat(64)}`;

    expect(describePinSetProblems(pinSetProblems(mutated))).toEqual([
      "pin for receipt-sample-2026-12-03 was CHANGED. Existing pins are frozen (P4).",
    ]);
  });
});

describe("an unreviewed addition fails the guard", () => {
  it("reports an entry the frozen list does not carry", () => {
    const added = committed();
    added.pins.push({ resultId: "a-receipt-nobody-reviewed", pin: `sha256:${"c".repeat(64)}` });
    const problems = pinSetProblems(added);

    expect(problems.added).toEqual(["a-receipt-nobody-reviewed"]);
    expect(pinSetIsFrozen(added)).toBe(false);
  });

  it("requires the frozen list to be amended in the same commit", () => {
    const added = committed();
    added.pins.push({ resultId: "a-receipt-nobody-reviewed", pin: `sha256:${"c".repeat(64)}` });

    expect(describePinSetProblems(pinSetProblems(added))).toEqual([
      "pin for a-receipt-nobody-reviewed was ADDED without amending FROZEN_PINS. " +
        "Adding a pin is a reviewed amendment: update both in one commit.",
    ]);
  });
});

describe("a malformed pin file is reported as malformed", () => {
  it("does not claim every pin was removed", () => {
    // The distinction matters: "every pin was removed" for a file that is not a pin file
    // sends a reader looking for a deletion that did not happen.
    const problems = pinSetProblems({ schema: "legacy-pins/v0", pins: [] });

    expect(problems.structural).toEqual(["schema is not legacy-pins/v1"]);
    expect(problems.removed).toEqual([]);
  });

  it("rejects a non-object", () => {
    expect(pinSetProblems(null).structural).toEqual(["not an object"]);
  });

  it("rejects a pins value that is not an array", () => {
    expect(pinSetProblems({ schema: FROZEN_SCHEMA, pins: {} }).structural).toEqual([
      "pins is not an array",
    ]);
  });

  it("rejects an entry whose digest is not sha256", () => {
    const malformed = { schema: FROZEN_SCHEMA, pins: [{ resultId: "x", pin: "md5:abc" }] };

    expect(pinSetProblems(malformed).structural).toEqual(["pin[0] is not a sha256 digest"]);
  });
});
