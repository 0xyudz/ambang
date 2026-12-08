import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

import { readRegistrySource } from "../../../../adapters/storage/registry-reader.js";
import { runAccess } from "../../../../app/src/pages/intelligence/panel-access.js";
import { subjectLines } from "../../../../app/src/pages/intelligence/subject-lines.js";
import { capabilityOf } from "../../../../app/src/state/capability.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

/**
 * What the Intelligence page says about the six pools the repository ships.
 *
 * ## Why this is not a copy of `planner-authorization.test.tsx`
 *
 * That file asks what the *configure step* concludes. This one asks a different question: does
 * the Intelligence area keep the three facts apart on the real committed data? The failure it
 * guards is specific to this area — a page that reads "Research only" as "there is nothing here"
 * would be wrong about five of the six pools, which each have at least one recorded scan, and a
 * page that offered the four run panels as if they had figures would be wrong about all six.
 *
 * ## Why the data is read from disk
 *
 * The page reads over `fetch`; this test reads the same bytes through the same
 * `readRegistrySource` the offline verifier uses. A stub would prove something about the stub.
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

function newestEntryFor(pool: string): SnapshotIndexEntry {
  const entries = index().filter((entry) => entry.pool === pool);
  return entries.reduce((best, entry) => (entry.date > best.date ? entry : best));
}

function snapshotOf(entry: SnapshotIndexEntry): Snapshot {
  const file = path.join(DATA_DIR, "snapshots", entry.pool, `${entry.date}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as Snapshot;
}

function evidence() {
  return readRegistrySource(DATA_DIR);
}

describe("the six committed pools, as the Intelligence page sees them", () => {
  it("names pools the catalogue actually ships, so a typo cannot pass", () => {
    const shipped = new Set(index().map((entry) => entry.pool));

    for (const pool of COMMITTED) expect(shipped.has(pool.pool), pool.name).toBe(true);
    expect(shipped.size).toBe(COMMITTED.length);
  });

  for (const pool of COMMITTED) {
    describe(pool.name, () => {
      const entry = newestEntryFor(pool.pool);
      const snapshot = snapshotOf(entry);
      const capability = capabilityOf({ present: true, snapshot }, evidence(), AS_OF);

      it("states a committed snapshot as its data availability", () => {
        const lines = subjectLines({
          capability,
          recordings: { hourly: false, exit: false, basis: false },
          date: entry.date,
          historyDays: snapshot.series.day.length,
          newestDate: entry.date,
        });
        const data = lines[0];
        if (data === undefined) throw new Error("expected a data line");

        expect(data.state).toBe("Committed snapshot");
        expect(data.detail).toContain(entry.date);
      });

      it("refuses the four run panels with the classifier's rule", () => {
        const access = runAccess(capability);

        expect(access.state).toBe("refused");
        if (access.state !== "refused") throw new Error("expected refusal");
        expect(access.reason).toContain("R01");
        expect(access.missing).toContain("data/registry/registry.json");
      });

      it("keeps the run refusal separate from the research count", () => {
        // The refusal is a fact about Ambang's evidence. The research line is a count of
        // committed files. A page that let one stand in for the other would tell a reader
        // with three recorded scans that nothing is known about the pool.
        const simulation = subjectLines({
          capability,
          recordings: { hourly: false, exit: false, basis: false },
          date: entry.date,
          historyDays: snapshot.series.day.length,
          newestDate: entry.date,
        })[2];
        if (simulation === undefined) throw new Error("expected a simulation line");

        expect(simulation.state).toBe("Research only");
        expect(simulation.detail).toContain("not a verdict on the pool");
      });
    });
  }
});
