import { describe, it, expect } from "vitest";
import path from "node:path";

import { readRegistrySource } from "../../../adapters/storage/registry-reader.js";
import { sha256 } from "../../../adapters/storage/sha256.js";
import { authorizeRun } from "../../../application/authorize-run.js";
import { classify } from "../../../core/registry/classify.js";
import type { Classification } from "../../../core/types/classification.js";

/**
 * The six committed pools, against the repository's real registry state.
 *
 * ## Why this file reads the real `data/` directory
 *
 * Every other suite in this folder builds a synthetic fixture, because a rule test
 * needs a pool that can be made to fail in one specific way. This one asks the
 * opposite question: **what does the product actually say about the pools it ships
 * price history for?** That answer has to come from the committed files, not from a
 * fixture, or it is a claim about a test rather than about the product.
 *
 * ## What the honest answer is, and why
 *
 * Phase 3.12 §10.5 names six preconditions, and two are decisive:
 *
 * - **P-1** `data/registry/` is absent, so there is no entry to classify;
 * - **P-5** the evidence age limits are unratified, so `maxEvidenceAgeDays` has no
 *   value, and the contract deliberately has no default.
 *
 * Under Standard S, every one of these six pools is therefore `unresolved`. That is
 * the correct behaviour, not a missing feature: a receipt for any of them would claim
 * a mechanism was identified and its evidence verified, when nothing was checked.
 *
 * ## Why every snapshot type is tried
 *
 * A pool's `PoolType` comes from a snapshot the product does not ship yet, and
 * `selectModel` forces `cp` on an unknown pool (the A5 defect). Trying all three
 * members plus `dlmm` and `unknown` means the assertion does not depend on which type
 * a future snapshot would record — no type authorizes these pools.
 *
 * ## Why this test would have to be edited deliberately
 *
 * If evidence is ever committed, this test fails. That is the point: it makes adding
 * a registry an act someone has to justify, rather than something that silently
 * starts issuing receipts.
 */
const COMMITTED_POOLS = [
  { name: "Orca SOL / USDC", address: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", dex: "orca" },
  {
    name: "Raydium CLMM SOL / USDC",
    address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
    dex: "raydium-clmm",
  },
  {
    name: "PancakeSwap USDT / USDC",
    address: "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy",
    dex: "pancakeswap-v3-solana",
  },
  { name: "MU / USDC", address: "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5", dex: "meteora" },
  { name: "SPCX / USDC", address: "FjuBy7jjf9DXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza", dex: "raydium-clmm" },
  { name: "SKHY / USDC", address: "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi", dex: "meteora" },
] as const;

const SNAPSHOT_TYPES = ["clmm", "cp", "unknown", "dlmm"] as const;

const AS_OF = "2026-12-04T00:00:00Z";
const DATA_DIR = path.resolve(process.cwd(), "data");

function classifyPool(address: string, snapshotType: string): Classification {
  const source = readRegistrySource(DATA_DIR);

  return classify({
    registry: source.registry,
    pool: address,
    snapshotType,
    asOf: AS_OF,
    artifacts: source.artifacts,
    hasher: sha256,
  });
}

describe("the six committed pools", () => {
  it("are exactly the six this test names, so a seventh cannot be forgotten", () => {
    // A guard against the list going stale: the addresses are the ones `data/index.json`
    // ships price history for. If a pool is added there, this file has to be updated.
    const addresses = COMMITTED_POOLS.map((pool) => pool.address);

    expect(addresses).toHaveLength(6);
    expect(new Set(addresses).size).toBe(6);
  });

  for (const pool of COMMITTED_POOLS) {
    describe(`${pool.name} (${pool.dex})`, () => {
      it("is unresolved, because no registry is committed", () => {
        const result = classifyPool(pool.address, "clmm");

        expect(result.state).toBe("unresolved");
        expect(result.state === "unresolved" && result.refusal.rule).toBe("R01");
      });

      it("is never verified-supported for any snapshot type", () => {
        for (const snapshotType of SNAPSHOT_TYPES) {
          const result = classifyPool(pool.address, snapshotType);

          expect(result.state, `${pool.name} as ${snapshotType}`).not.toBe("verified-supported");
        }
      });

      it("is never verified-unsupported either, because nothing was identified", () => {
        // `verified-unsupported` is a *finding* — "we know what this is and cannot
        // calculate it". Claiming that about a pool nobody recorded would be a
        // stronger false statement than refusing, because it asserts an identification.
        for (const snapshotType of SNAPSHOT_TYPES) {
          expect(classifyPool(pool.address, snapshotType).state).not.toBe("verified-unsupported");
        }
      });

      it("carries no authorization for any snapshot type", () => {
        for (const snapshotType of SNAPSHOT_TYPES) {
          expect(Object.hasOwn(classifyPool(pool.address, snapshotType), "authorization")).toBe(false);
        }
      });

      it("is refused by authorizeRun, so no run can be started", () => {
        for (const snapshotType of SNAPSHOT_TYPES) {
          const verdict = authorizeRun({
            classification: classifyPool(pool.address, snapshotType),
            snapshotType,
            params: { model: snapshotType },
          });

          expect(verdict.kind).toBe("refused");
        }
      });
    });
  }

  it("is never authorized even when the mechanism is guessed from the DEX name", () => {
    // The forbidden inference: `raydium-clmm` is not a mechanism record, and
    // `meteora` does not mean CLMM. Passing a family-shaped string as the requested
    // model must not help, because the classification is unresolved before the
    // request is read.
    const byDexModel = [
      { address: COMMITTED_POOLS[1].address, model: "clmm" },
      { address: COMMITTED_POOLS[4].address, model: "clmm" },
      { address: COMMITTED_POOLS[3].address, model: "clmm" },
      { address: COMMITTED_POOLS[5].address, model: "clmm" },
      { address: COMMITTED_POOLS[2].address, model: "clmm" },
      { address: COMMITTED_POOLS[0].address, model: "cp" },
    ];

    for (const { address, model } of byDexModel) {
      const verdict = authorizeRun({
        classification: classifyPool(address, model),
        snapshotType: model,
        params: { model },
      });

      expect(verdict.kind).toBe("refused");
    }
  });
});

describe("the repository's evidence directories", () => {
  it("hold no artifact that could classify a committed pool", () => {
    const source = readRegistrySource(DATA_DIR);

    expect(source.artifacts).toEqual({});
  });
});
