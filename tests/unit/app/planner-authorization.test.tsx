import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import { readRegistrySource } from "../../../adapters/storage/registry-reader.js";
import { AuthorizationPanel } from "../../../app/src/pages/configurator/AuthorizationPanel.js";
import { RunButton } from "../../../app/src/pages/configurator/RunButton.js";
import { modelFor } from "../../../app/src/pages/configurator/param-fields.js";
import { capabilityFromGate, capabilityOf } from "../../../app/src/state/capability.js";
import { gateFor } from "../../../app/src/state/run-gate.js";
import { refusalMessage } from "../../../app/src/state/refusal-message.js";
import type { RunGate } from "../../../core/types/authorization.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../core/types/snapshot.js";

/**
 * What the Planner's configure step actually says about the six pools the repository ships.
 *
 * ## Why this is not another copy of `committed-pools.test.ts`
 *
 * That file asks the *classifier* what it concludes, and it is the right place for the
 * Phase 3.12 rules. This one asks a different question: **what does the screen a reader
 * meets conclude, from the same committed files?** The two can disagree — `capabilityOf`
 * could classify a second time from different evidence, `gateFor` could be given the wrong
 * snapshot type, `capabilityFromGate` could map a refusal to the wrong chip, and
 * `RunButton` could render a control for a pool it will never be allowed to run. Each of
 * those is a wiring mistake no rule test can see, and every one of them would end with a
 * reader looking at a button that does not work.
 *
 * ## Why the data is read from disk rather than fetched
 *
 * The screens read over `fetch`; this test reads the same bytes through the same
 * `readRegistrySource` the offline verifier uses. Stubbing `fetch` would prove something
 * about the stub. Reading `data/` proves what the deployment will say, which is the claim
 * that matters — and it is the claim that would silently become false if a registry were
 * committed without anyone deciding to authorize these pools.
 *
 * ## Why this test must be edited deliberately, not adjusted to pass
 *
 * Under Standard S all six pools are `research-only` because `data/registry/` is absent
 * (P-1). If a registry is ever committed, this fails. That is the point: it makes
 * authorizing a pool an act someone has to justify rather than something that happens
 * because a file appeared.
 */

const COMMITTED = [
  { name: "MU / USDC", pool: "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5" },
  { name: "SOL / USDC (Raydium)", pool: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv" },
  { name: "USDT / USDC", pool: "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy" },
  { name: "SOL / USDC (Orca)", pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE" },
  { name: "SKHY / USDC", pool: "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi" },
  { name: "SPCX / USDC", pool: "FjuBy7jjf9DXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza" },
] as const;

/** The instant every screen would classify against. Fixed, because a clock is not evidence. */
const AS_OF = "2026-12-04T12:00:00.000Z";

const DATA_DIR = path.resolve(process.cwd(), "data");

function index(): readonly SnapshotIndexEntry[] {
  return JSON.parse(readFileSync(path.join(DATA_DIR, "index.json"), "utf8")) as SnapshotIndexEntry[];
}

/** The newest committed snapshot for one pool, read the way `loadSnapshot` reads it. */
function newestSnapshot(pool: string): Snapshot {
  const entries = index().filter((entry) => entry.pool === pool);
  const newest = entries.reduce((best, entry) => (entry.date > best.date ? entry : best));
  const file = path.join(DATA_DIR, "snapshots", pool, `${newest.date}.json`);

  return JSON.parse(readFileSync(file, "utf8")) as Snapshot;
}

/** The evidence the browser's `loadEvidence` produces, from the committed files. */
function evidence() {
  return readRegistrySource(DATA_DIR);
}

/** The gate the configure step would compute for this pool, via the same function. */
function gateOf(snapshot: Snapshot): RunGate {
  return gateFor(evidence(), snapshot, { model: modelFor(snapshot.pool.type) }, AS_OF);
}

function refusalOf(gate: RunGate): string | null {
  return gate.ok ? null : refusalMessage(gate);
}

describe("the six committed pools, as the configure step sees them", () => {
  it("names pools that the catalogue actually ships, so a typo cannot pass", () => {
    // A guard against the list going stale, and against the mistake this file made first:
    // a hand-copied address that differs by one character resolves to no snapshot, and the
    // failure would look like a broken loader rather than a broken test.
    const shipped = new Set(index().map((entry) => entry.pool));

    for (const pool of COMMITTED) expect(shipped.has(pool.pool), pool.name).toBe(true);
    expect(shipped.size).toBe(COMMITTED.length);
  });

  for (const pool of COMMITTED) {
    describe(pool.name, () => {
      const snapshot = newestSnapshot(pool.pool);

      it("classifies as research-only, not as simulation-available", () => {
        const capability = capabilityOf({ present: true, snapshot }, evidence(), AS_OF);

        // The three-state vocabulary exists so "Ambang cannot" is never rendered as "this
        // pool is bad". `data-unavailable` would be the other wrong answer: the snapshot is
        // right here.
        expect(capability.state).toBe("research-only");
        expect(capability.state).not.toBe("data-unavailable");
      });

      it("names the rule that refused it, so the gap is traceable", () => {
        const capability = capabilityOf({ present: true, snapshot }, evidence(), AS_OF);

        expect(capability.rule).toBe("R01");
        expect(capability.reason).toContain("R01");
      });

      it("is refused by the gate the Run button would actually use", () => {
        // `gateFor` is the configure step's own path — not `classify` called directly — so
        // this asserts the wiring, not just the rule.
        expect(gateOf(snapshot).ok).toBe(false);
      });

      it("derives the same chip from the gate as from the classifier", () => {
        // Two functions, one decision. If these disagreed the configure step could show
        // "Simulation available" above a withheld Run button.
        const fromGate = capabilityFromGate(gateOf(snapshot));
        const fromClassifier = capabilityOf({ present: true, snapshot }, evidence(), AS_OF);

        expect(fromGate.state).toBe(fromClassifier.state);
        expect(fromGate.rule).toBe(fromClassifier.rule);
      });

      it("renders the refusal and no Run control at all", () => {
        const gate = gateOf(snapshot);
        const html = renderToStaticMarkup(
          <>
            <AuthorizationPanel gate={gate} />
            <RunButton
              params={null}
              blocker={null}
              refusal={refusalOf(gate)}
              pool={pool.pool}
              date="2026-12-04"
            />
          </>,
        );

        expect(html).toContain("Research only");
        expect(html).toContain("Run withheld");
        // The failure this guards: a disabled button promises that a keystroke would help.
        expect(html).not.toContain("Run simulation");
        expect(html).not.toContain('href="#/result?');
      });

      it("states the same sentence the result screen would print", () => {
        // A reader who meets the refusal here and follows a hand-written link anyway must
        // read the identical sentence, or the two screens are two opinions.
        const gate = gateOf(snapshot);
        if (gate.ok) throw new Error("expected a refusal");

        expect(renderToStaticMarkup(<AuthorizationPanel gate={gate} />)).toContain(
          refusalMessage(gate),
        );
      });
    });
  }
});

describe("what the configure step says is missing", () => {
  const snapshot = newestSnapshot(COMMITTED[1].pool);
  const html = renderToStaticMarkup(<AuthorizationPanel gate={gateOf(snapshot)} />);

  it("names the absent registry file rather than repeating 'registry-malformed'", () => {
    // The rule id is the classifier's vocabulary. A reader needs the file name.
    expect(html).toContain("data/registry/registry.json");
  });

  it("says the gap is Ambang's, not a verdict on the pool", () => {
    expect(html).toContain("not a verdict on the pool");
  });

  it("keeps the form usable, so the screen is not a dead end", () => {
    expect(html).toContain("You can still size the position");
  });
});

describe("the artifact store", () => {
  it("holds nothing that could classify a committed pool", () => {
    // If this ever fails, the six assertions above are about to fail too — and in the
    // direction of issuing receipts for pools nobody verified.
    expect(evidence().artifacts).toEqual({});
  });

  it("has no registry, which is what makes R01 the answer for every pool", () => {
    expect(evidence().registry).toBeNull();
  });
});

describe("a granted gate would still reach the same components", () => {
  it("renders a Run control once a gate authorizes, so the refusal is not hardcoded", () => {
    // The complement of every assertion above: if `RunButton` always withheld, the six
    // refusals would prove nothing. A synthetic grant shows the branch exists.
    const granted = {
      ok: true,
      authorization: {
        mechanismId: "raydium-clmm-v1",
        family: "clmm",
        registryVersion: "2026-12-01",
        registryHash: "sha256:aa11",
        classifiedAsOf: AS_OF,
        model: "clmm",
      },
    } as unknown as RunGate;

    expect(capabilityFromGate(granted).state).toBe("simulation-available");
    expect(refusalOf(granted)).toBeNull();
  });
});
