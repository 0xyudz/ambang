import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { computeExitDependency } from "../../core/engine/exit/exit-dependency.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { ExitScan } from "../../core/types/exit-dependency.js";

/**
 * The exit share, measured against the **committed** scans.
 *
 * ## Why this test exists at all
 *
 * Every other test of this feature uses hand-built routes, which prove the arithmetic
 * but not that the arithmetic agrees with the data on disk. This one reads the four
 * recorded scans from `data/exit/` and pins the figures the product prints, so a change
 * that quietly moves a share — a different stable list, a classification rule that
 * starts reading symbols, a reserve parsed as a string — fails here rather than on the
 * screen.
 *
 * ## Where the expected numbers come from
 *
 * They were measured independently, by paging `tokens/{mint}/pools` by hand and adding
 * the stable reserves, before the engine existed. That is the point: the engine
 * reproducing a figure it did not produce is evidence, whereas an engine reproducing
 * its own earlier output is only evidence that it has not changed.
 *
 * ## Why each pool is named explicitly
 *
 * The two SOL pools share one scan, so the same file must yield two different shares
 * depending on which pool is asked about. That is the property the file's design rests
 * on, and it is only visible if both pools are asserted against the same file.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const DATA = new URL("../../data/exit/", import.meta.url);

const SOL = "So11111111111111111111111111111111111111112";
const MU = "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1";
const SPCX = "SPCXxcqXj6e5dJDVNovHN8744zkbhM2bYudU45BimGb";
const SKHY = "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3";

const ORCA_POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM_POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const MU_POOL = "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5";
const SPCX_POOL = "FjuBy7jjf9DXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza";
const SKHY_POOL = "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi";

function scanOf(mint: string): ExitScan {
  return JSON.parse(readFileSync(new URL(`${mint}.json`, DATA), "utf8")) as ExitScan;
}

function readingFor(mint: string, thisPool: string) {
  const scan = scanOf(mint);
  return computeExitDependency({
    tokenMint: scan.tokenMint,
    tokenSymbol: scan.tokenSymbol,
    thisPool,
    routes: scan.routes,
    config: CONFIG.exitDependency,
    truncated: scan.truncated,
  });
}

describe("the recorded scans produce the measured shares", () => {
  it("SKHY: one Meteora pool holds most of the stable exit", () => {
    const reading = readingFor(SKHY, SKHY_POOL);

    expect(reading.sharePct).toBeCloseTo(87.216, 2);
    expect(reading.concentrationHhi).toBeCloseTo(0.7665, 3);
    expect(reading.effectiveVenues).toBeCloseTo(1.3046, 3);
    expect(reading.stableRoutes).toHaveLength(8);
  });

  it("MU: one Meteora pool holds most, with slightly more spread", () => {
    const reading = readingFor(MU, MU_POOL);

    expect(reading.sharePct).toBeCloseTo(71.307, 2);
    expect(reading.concentrationHhi).toBeCloseTo(0.5501, 3);
    expect(reading.stableRoutes).toHaveLength(12);
  });

  it("SPCX: the exit is spread over several venues", () => {
    const reading = readingFor(SPCX, SPCX_POOL);

    expect(reading.sharePct).toBeCloseTo(57.921, 2);
    expect(reading.concentrationHhi).toBeCloseTo(0.4087, 3);
    expect(reading.stableRoutes).toHaveLength(9);
  });

  it("SOL: one scan, two pools, two different shares", () => {
    const orca = readingFor(SOL, ORCA_POOL);
    const raydium = readingFor(SOL, RAYDIUM_POOL);

    expect(orca.sharePct).toBeCloseTo(35.855, 2);
    expect(raydium.sharePct).toBeCloseTo(11.366, 2);
    // The same market, so the same spread — only the numerator moves.
    expect(orca.concentrationHhi).toBeCloseTo(raydium.concentrationHhi!, 12);
  });

  it("every recorded scan is truncated, so every share is an upper bound", () => {
    for (const mint of [SOL, MU, SPCX, SKHY]) {
      expect(readingFor(mint, SKHY_POOL).truncated).toBe(true);
    }
  });

  it("the position's own pool reserve matches the reserve the file records for it", () => {
    const scan = scanOf(SKHY);
    const mine = scan.routes.find((route) => route.poolAddress === SKHY_POOL);

    expect(readingFor(SKHY, SKHY_POOL).thisPoolReserveUsd).toBeCloseTo(mine!.reserveUsd, 6);
  });

  it("classifies by mint, so a volatile counterparty is excluded from the total", () => {
    const reading = readingFor(SKHY, SKHY_POOL);
    // The scan holds SKHY/MU and SKHY/GOOGLx routes; both are long-tail pairs.
    expect(reading.excludedRoutes.length).toBeGreaterThan(0);
    expect(reading.excludedRoutes.every((route) => route.routeClass !== "stable")).toBe(true);
    expect(reading.routesObserved).toBe(80);
  });

  it("refuses a pool whose counterparty is not stable, rather than inventing a share", () => {
    // `4tbft43F…` is a real SKHY/SOL pool in the committed scan: it was seen, and its
    // counterparty is not a configured stablecoin.
    const reading = readingFor(SKHY, "4tbft43FPRgkZ2TcgE9PjRZxYKNURgJULyBvkwp6NGrt");

    expect(reading.unavailable).toBe("this-pool-not-stable");
    expect(reading.sharePct).toBeNull();
    expect(reading.thisPoolReserveUsd).toBeNull();
  });

  it("distinguishes a pool the bounded scan never reached from one it measured as volatile", () => {
    // A pool address that is genuinely absent from the scan. Because every recorded
    // scan is truncated, this is a gap in the fetch and must not be reported as a
    // finding about the venue — the two sentences are different claims.
    const reading = readingFor(SKHY, ORCA_POOL);

    expect(reading.unavailable).toBe("this-pool-not-scanned");
    expect(reading.sharePct).toBeNull();
    // The market itself is still measured; only this pool's part in it is unknown.
    expect(reading.stableRoutes).toHaveLength(8);
    expect(reading.concentrationHhi).not.toBeNull();
  });
});
