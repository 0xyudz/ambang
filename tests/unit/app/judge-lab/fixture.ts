import { readFileSync } from "node:fs";

import { defaultPosition } from "../../../../app/src/pages/position/position-defaults.js";
import { sha256 } from "../../../../core/hash/sha256.js";
import { parseConfig } from "../../../../config/parse-config.js";
import type { JudgeContext, JudgeTarget } from "../../../../app/src/pages/judge-lab/check-types.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The judge lab's real context: the three committed snapshots and their defaults.
 *
 * Not a stub. Every check in the lab is a claim about what the engine does to the
 * files a judge can open, so a fixture that invented a snapshot would test the
 * fixture rather than the engine. These are the same files the page loads, read the
 * same way, with the same hasher `scripts/verify.mjs` bundles.
 *
 * The fee tier resolves through `defaultPosition`, which walks the recorded → typical
 * → user chain. Only PancakeSwap has no resolvable tier: `config/config.json` records
 * no entry for `pancakeswap-v3-solana`, so the lab drops it with a reason. Raydium
 * records `feeTier: null` and resolves through the venue-typical fallback; Orca
 * records a tier of its own.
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

/** One target, or a thrown error naming the reason — never a silent skip. */
export function targetFor(pool: string): JudgeTarget {
  const snapshot = readSnapshot(pool);
  const params = defaultPosition(snapshot);

  if (params === null) {
    throw new Error(`No resolvable fee tier for ${pool}, so the fixture cannot build a position.`);
  }

  return { snapshot, params };
}

export const TARGETS: readonly JudgeTarget[] = [POOL_RAYDIUM, POOL_ORCA].map(targetFor);

/**
 * The snapshots the lab drops, and why.
 *
 * PancakeSwap v3 on Solana publishes seventeen fee tiers and `config/config.json`
 * records none for it, so `defaultPosition` returns `null` and the lab cannot build a
 * position. That is the product working as designed — asking the user rather than
 * inventing a tier — and it is why `useJudgeTargets` reports a skip count instead of
 * quietly checking fewer snapshots. The fixture mirrors it so the checks are tested
 * on exactly the targets the page loads.
 */
export const SKIPPED_POOL = POOL_PANCAKE;

export const CONTEXT: JudgeContext = { targets: TARGETS, config: CONFIG, hasher: sha256 };

/** The same context with no snapshots, for the refusal paths. */
export const EMPTY_CONTEXT: JudgeContext = { targets: [], config: CONFIG, hasher: sha256 };

/** A context whose hasher is deliberately wrong, to prove a check can fail. */
export function brokenHasherContext(): JudgeContext {
  return {
    targets: TARGETS,
    config: CONFIG,
    hasher: () => "sha256:0000000000000000000000000000000000000000000000000000000000000000",
  };
}
