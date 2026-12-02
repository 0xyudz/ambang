import { describe, it, expect } from "vitest";

import { formKey } from "../../../../app/src/pages/configurator/ConfiguratorPage.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The form's remount key.
 *
 * React keeps component state when the element type and position match, so a
 * route change that swapped the pool without swapping the key left the previous
 * pool's typed values in the fields. That was measured in the browser: PancakeSwap
 * has no fee tier so its field starts empty, and navigating from there to Orca
 * (which does have a DEX default) left Orca's field empty as well — the form said
 * "Fee tier is required" on a pool whose chain result supplied 0.30%.
 *
 * These tests pin the two properties a key has to have: it changes with the pool,
 * and it changes with the snapshot of the same pool.
 */

function snapshot(fetchedAt: string): Snapshot {
  return { fetchedAt } as Snapshot;
}

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

describe("formKey", () => {
  it("changes when the pool changes", () => {
    expect(formKey(ORCA, snapshot("2026-12-02T00:00:00Z"))).not.toBe(
      formKey(RAYDIUM, snapshot("2026-12-02T00:00:00Z")),
    );
  });

  it("changes when the same pool has a newer snapshot", () => {
    // Two days of the same pool are two different data sets, so the form must not
    // carry a fee typed against the old one.
    expect(formKey(ORCA, snapshot("2026-12-02T00:00:00Z"))).not.toBe(
      formKey(ORCA, snapshot("2026-12-03T00:00:00Z")),
    );
  });

  it("is stable for the same pool and snapshot, so a re-render does not reset the form", () => {
    // The other half of the contract: a key that changed on every render would
    // remount on every keystroke and the user could never type anything.
    expect(formKey(ORCA, snapshot("2026-12-02T00:00:00Z"))).toBe(
      formKey(ORCA, snapshot("2026-12-02T00:00:00Z")),
    );
  });

  it("names the pool, so a React error trace identifies the subject", () => {
    expect(formKey(ORCA, snapshot("2026-12-02T00:00:00Z"))).toContain(ORCA);
  });
});
