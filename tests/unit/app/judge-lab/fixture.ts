import { readFileSync } from "node:fs";

import { defaultPosition } from "../../../../app/src/pages/position/position-defaults.js";
import { sha256 } from "../../../../core/hash/sha256.js";
import { parseConfig } from "../../../../config/parse-config.js";
import { authorizedGate, refusedGate } from "../../registry/gate.js";import type { JudgeContext, JudgeTarget } from "../../../../app/src/pages/judge-lab/check-types.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The judge lab's real context: the committed snapshots and their defaults.
 *
 * Not a stub. Every check in the lab is a claim about what the engine does to the files
 * a judge can open, so a fixture that invented a snapshot would test the fixture rather
 * than the engine. These are the same files the page loads, read the same way, with the
 * same hasher `scripts/verify.mjs` bundles.
 *
 * The fee tier resolves through `defaultPosition`, which walks the recorded → typical →
 * user chain. Only PancakeSwap has no resolvable tier: `config/config.json` records no
 * entry for `pancakeswap-v3-solana`, so the lab drops it with a reason. Raydium records
 * `feeTier: null` and resolves through the venue-typical fallback; Orca records a tier
 * of its own.
 *
 * ## Why the gates come from two different places
 *
 * The **refusal** is the production answer: this repository has no registry (P-1), so
 * `classify` refuses every committed pool with R01 and the receipt row cannot run. The
 * tests assert that sentence, because that is what ships. `refusedGate()` produces it by
 * running the real `gateRun` over the evidence production reads — no registry at all —
 * so the refusal is the classifier's own rather than a literal written here.
 *
 * The **grant** cannot come from production — there is nothing to grant — so it comes
 * from the synthetic registry in `tests/unit/registry/fixture.ts`, through
 * `authorizedGate()`, which calls the same `gateRun`. That keeps the success path honest:
 * the authorization the granting context carries was computed by `classify` over a
 * registry the fixture declares, not written by hand here. The fixture's registry
 * registers the committed Raydium address, so the gate is a real answer about a real
 * pool; it is *not* a claim that the repository has recorded evidence for it, and
 * nothing is written to `data/`.
 */

export const POOL_RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
export const POOL_PANCAKE = "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy";
export const POOL_ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";

export const DATE = "2026-12-02";

export const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

export function readSnapshot(pool: string): Snapshot {
  return JSON.parse(readFileSync(`data/snapshots/${pool}/${DATE}.json`, "utf8")) as Snapshot;
}

/**
 * One target, with the gate the product computes for it.
 *
 * The default gate is the production refusal, which is what the page would produce
 * today. A caller that needs the success path passes a granting gate.
 */
export function targetFor(pool: string, gate: RunGate = refusedGate()): JudgeTarget {
  const snapshot = readSnapshot(pool);
  const params = defaultPosition(snapshot);

  if (params === null) {
    throw new Error(`No resolvable fee tier for ${pool}, so the fixture cannot build a position.`);
  }

  return { snapshot, params, gate };
}

export const TARGETS: readonly JudgeTarget[] = [POOL_RAYDIUM, POOL_ORCA].map((pool) =>
  targetFor(pool),
);

/**
 * The snapshots the lab drops, and why.
 *
 * PancakeSwap v3 on Solana publishes seventeen fee tiers and `config/config.json` records
 * none for it, so `defaultPosition` returns `null` and the lab cannot build a position.
 * That is the product working as designed — asking the user rather than inventing a tier
 * — and it is why `useJudgeTargets` reports a skip count instead of quietly checking
 * fewer snapshots. The fixture mirrors it so the checks are tested on exactly the targets
 * the page loads.
 */
export const SKIPPED_POOL = POOL_PANCAKE;

/**
 * The context the product ships: every target's gate refused.
 *
 * The fixture uses the real refusal rather than a stub, so the checks are tested against
 * the behaviour the product actually ships. Under Standard S no committed pool is
 * classified, so the receipt row cannot run — and the tests assert that sentence rather
 * than a green tick nobody could justify.
 */
export const CONTEXT: JudgeContext = {
  targets: TARGETS,
  config: CONFIG,
  hasher: sha256,
  now: () => "2026-12-03T00:00:00.000Z",
};

/** The same context with no snapshots, for the refusal paths. */
export const EMPTY_CONTEXT: JudgeContext = {
  targets: [],
  config: CONFIG,
  hasher: sha256,
  now: () => "2026-12-03T00:00:00.000Z",
};

/** A context whose hasher is deliberately wrong, to prove a check can fail. */
export function brokenHasherContext(): JudgeContext {
  return {
    targets: TARGETS,
    config: CONFIG,
    hasher: () => "sha256:0000000000000000000000000000000000000000000000000000000000000000",
    now: () => "2026-12-03T00:00:00.000Z",
  };
}

/**
 * A context whose target carries a gate `classify` actually granted.
 *
 * ## What this is, and what it is not
 *
 * The gate comes from `authorizedGate()`, which calls the real `gateRun` over the
 * synthetic registry in `tests/unit/registry/fixture.ts`. So the authorization is the
 * one `classify` produced: it names `raydium:poolstate-clmm`, it carries a digest of the
 * registry that was read, and `authorizeRun` checked the requested model against it.
 *
 * It is **not** a claim that this repository has recorded evidence for the committed
 * Raydium pool. `data/registry/` and `data/evidence/` remain absent, every committed
 * pool remains `unresolved` in production, and the fixture is never written to disk.
 * What it proves is the narrower thing these tests are about: that a check *can* run
 * when a classification exists, so a test can tell "the row refuses because there is no
 * evidence" apart from "the row refuses because it is broken".
 *
 * ## Why this context holds one target
 *
 * The fixture registry registers exactly one address, so there is exactly one gate
 * `classify` can grant. A context that carried that gate beside a second pool's snapshot
 * would be a context where an authorization for one pool sits next to another — which is
 * the side door §7.7 closes, and it must not be reachable even from a test helper. So
 * the granting context is Raydium alone, and a test that needs a second pool uses
 * `CONTEXT`, where every gate is refused and the refusal is the assertion.
 */
export function grantingContext(): JudgeContext {
  return {
    targets: [{ ...TARGETS[0]!, gate: authorizedGate() }],
    config: CONFIG,
    hasher: sha256,
    now: () => "2026-12-03T00:00:00.000Z",
  };
}
