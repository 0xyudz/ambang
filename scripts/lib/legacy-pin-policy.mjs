/**
 * P4 — the pin set is append-only and frozen.
 *
 * ## What this guard can and cannot do
 *
 * Phase 3.12 §8.4 states the limitation before this file existed: nothing protects
 * `data/receipts/legacy-pins.json` the way `registryHash` protects the registry. The
 * release manifest that §8.4 *proposes* does not exist, so this guard is the substitute
 * and its guarantee is narrower than "the file is immutable":
 *
 * - It detects a pin **removed** or **changed** since this list was written.
 * - It detects a pin **added** without also editing this list.
 * - It does **not** detect an edit to this list. An author who removes a pin and removes
 *   its expectation here in the same commit passes the guard.
 *
 * That last point is the whole of the guarantee, and it is a **review** control rather
 * than a cryptographic one. Both files live in the same repository, so whoever can edit
 * one can edit the other. What the guard buys is that the edit cannot be silent: a diff
 * that touches a pin *must* touch this list, and a reviewer sees both. That raises the
 * cost from "one file nobody looks at" to "two files that must move together".
 *
 * Stated plainly so no later reader upgrades it: this is not immutability, and it is not
 * attestation. The pin file is trusted because the repository is trusted.
 */

/**
 * The pin set as reviewed, frozen.
 *
 * Adding a legacy receipt is a **reviewed amendment**: append its entry to
 * `data/receipts/legacy-pins.json` *and* to this list, in one commit, so the two cannot
 * disagree without the disagreement appearing in the diff.
 *
 * Removing an entry is not a supported operation. Phase 3.12 P4 says the set is
 * append-only, and a pin that could be withdrawn would mean a receipt that verified
 * yesterday does not verify today — which is indistinguishable from tampering.
 */
export const FROZEN_PINS = [
  {
    resultId: "receipt-sample-2026-12-03",
    pin: "sha256:2ab9f65e1f833d8b495c94c535f45c6affe54de80358f2c53b03f279d5983074",
  },
];

/** The only pin-file schema this project has ever committed. */
export const FROZEN_SCHEMA = "legacy-pins/v1";

/**
 * Every way the committed pin set departs from the frozen list.
 *
 * Returns sentences rather than throwing so a failure names *all* the differences at
 * once. A guard that reports one problem per run turns a two-line fix into two CI
 * round-trips, and the second difference is the one that gets missed.
 *
 * `problems` are structural (the file is not a pin file at all); `removed` and `changed`
 * are the append-only violations; `added` is an amendment that skipped the review step.
 */
export function pinSetProblems(pinFile) {
  const structural = describeStructure(pinFile);
  if (structural.length > 0) return { structural, removed: [], changed: [], added: [] };

  const committed = new Map(pinFile.pins.map((entry) => [entry.resultId, entry.pin]));
  const frozen = new Map(FROZEN_PINS.map((entry) => [entry.resultId, entry.pin]));

  return {
    structural: [],
    removed: [...frozen.keys()].filter((resultId) => !committed.has(resultId)),
    changed: [...frozen.keys()].filter(
      (resultId) => committed.has(resultId) && committed.get(resultId) !== frozen.get(resultId),
    ),
    added: [...committed.keys()].filter((resultId) => !frozen.has(resultId)),
  };
}

/** Whether the pin set is exactly what was reviewed. */
export function pinSetIsFrozen(pinFile) {
  const problems = pinSetProblems(pinFile);

  return (
    problems.structural.length === 0 &&
    problems.removed.length === 0 &&
    problems.changed.length === 0 &&
    problems.added.length === 0
  );
}

/** The problems as sentences, ready to print. */
export function describePinSetProblems(problems) {
  const sentences = problems.structural.map((problem) => `pin file: ${problem}`);

  for (const resultId of problems.removed) {
    sentences.push(`pin for ${resultId} was REMOVED. The set is append-only (P4).`);
  }
  for (const resultId of problems.changed) {
    sentences.push(`pin for ${resultId} was CHANGED. Existing pins are frozen (P4).`);
  }
  for (const resultId of problems.added) {
    sentences.push(
      `pin for ${resultId} was ADDED without amending FROZEN_PINS. ` +
        "Adding a pin is a reviewed amendment: update both in one commit.",
    );
  }

  return sentences;
}

/**
 * The structural checks, which must pass before the set comparison means anything.
 *
 * A malformed file has no pins to compare, and reporting "every pin was removed" for it
 * would be a misleading way to say "this is not a pin file".
 */
function describeStructure(pinFile) {
  if (typeof pinFile !== "object" || pinFile === null) return ["not an object"];
  if (pinFile.schema !== FROZEN_SCHEMA) return [`schema is not ${FROZEN_SCHEMA}`];
  if (!Array.isArray(pinFile.pins)) return ["pins is not an array"];

  return entryStructureProblems(pinFile.pins);
}

/** Problems with individual entries: an unreadable entry cannot be compared. */
function entryStructureProblems(pins) {
  const problems = [];

  for (const [index, entry] of pins.entries()) {
    if (typeof entry !== "object" || entry === null) {
      problems.push(`pin[${index}] is not an object`);
      continue;
    }
    if (typeof entry.resultId !== "string" || entry.resultId === "") {
      problems.push(`pin[${index}] has no resultId`);
    }
    if (typeof entry.pin !== "string" || !/^sha256:[0-9a-f]{64}$/.test(entry.pin)) {
      problems.push(`pin[${index}] is not a sha256 digest`);
    }
  }

  return problems;
}
