/**
 * Type declarations for the architecture checker's helper modules.
 *
 * `scripts/lib/*.mjs` are plain ESM with no build step, so TypeScript has no
 * types for them. The alternative would be `allowJs` plus `checkJs` across the
 * whole repo, or loosening `strict` — both would weaken the compiler for every
 * real source file just to type two scripts.
 *
 * Declaring the surface here keeps `strict` intact everywhere and gives the
 * test suite a typed contract to assert against. If a helper changes shape, the
 * declaration must change with it, which is the point.
 */

declare module "*/arch-scan.mjs" {
  export function listFiles(root: string, extension: string, relativeTo?: string): string[];
  export function readSource(root: string, relativePath: string): string;
  export function countCodeLines(source: string): number;
  export function extractImportSpecifiers(source: string): string[];
}

declare module "*/facts-scan.mjs" {
  /** The four layers of the architecture, in dependency order. */
  export const LAYER_NAMES: readonly string[];

  /** How many `clamp*` functions `core/validation/clamps.ts` exports. */
  export function countClampFunctions(root: string): number;
  /** How many of the four layer directories exist on disk. */
  export function countLayers(root: string): number;
  /** Non-type `.ts` modules under `core/`. */
  export function countCoreModules(root: string): number;
  /** `.test.ts` / `.test.tsx` files under `tests/`. */
  export function countTestFiles(root: string): number;

  export function listFilesUnder(
    root: string,
    relativeDir: string,
    predicate: (file: string) => boolean,
  ): string[];

  export type ScannedFacts = {
    readonly clampFunctions: number;
    readonly layers: number;
    readonly coreModules: number;
    readonly testFiles: number;
  };

  export function scanFacts(root: string): ScannedFacts;
  export function isDirectory(candidate: string): boolean;
}

declare module "*/arch-rules.mjs" {
  export type ForbiddenRule = { readonly pattern: RegExp; readonly reason: string };

  export const CORE_FORBIDDEN: readonly ForbiddenRule[];
  export const ADAPTERS_FORBIDDEN: readonly ForbiddenRule[];
  export const APP_FORBIDDEN: readonly ForbiddenRule[];

  export const LAYER_RULES: readonly {
    readonly layer: string;
    readonly forbidden: readonly ForbiddenRule[];
  }[];

  export const SIZE_LIMITS: {
    readonly source: number;
    readonly tests: number;
    readonly scripts: number;
  };
  export const COVERED_ROOTS: readonly string[];

  export function limitFor(relativePath: string): number;
  export function isTypeOnlyPath(relativePath: string): boolean;
  export function expectedTestPath(sourceRelativePath: string): string;
}

declare module "*/gate-verdicts.mjs" {
  export const THRESHOLDS: {
    readonly g1RatioMin: number;
    readonly g1RatioMax: number;
    readonly g2SampleSize: number;
    readonly g2MinShare: number;
    readonly g3MinPools: number;
    readonly g3MinDepthDays: number;
    readonly g4MinPools: number;
    readonly g4MinTvlUsd: number;
    readonly g4MinCandles: number;
    readonly g5MinTrades: number;
  };

  export type Verdict = {
    readonly id: string;
    readonly pass: boolean;
    readonly evidence: string;
  };

  export type Summary = {
    readonly passed: number;
    readonly failed: number;
    readonly allPassed: boolean;
  };

  export function volumeRatio(volumeUsd: number, windowUsd: number): number | null;
  export function tokenAlternative(basePriceUsd: number): number | null;
  export function formatEvidenceNumber(value: number | null, decimals?: number): string;

  export function verdictG1(reading: {
    ratio: number | null;
    tokenAlternative: number | null;
  }): Verdict;
  export function verdictG2(sample: {
    nonNull: number;
    total: number;
    dexes: number;
  }): Verdict;
  export function verdictG3(
    depths: readonly { candles: number }[],
    poolsScanned?: number | null,
  ): Verdict;
  export function verdictG4(
    pools: readonly { reserveUsd: number; candles: number }[],
  ): Verdict;
  export function verdictG5(reading: { usable: number; total: number }): Verdict;
  export function summarise(
    verdicts: readonly { readonly id: string; readonly pass: boolean }[],
  ): Summary;
}

declare module "*/gate-report.mjs" {
  import type { Summary, Verdict } from "*/gate-verdicts.mjs";

  export function renderTable(verdicts: readonly Verdict[]): string;
  export function renderSummary(summary: Summary, calls: number): string;
}

declare module "*/gate-extract.mjs" {  export const G1_MIN_RESERVE_USD: number;
  export const G1_PRICE_LOW: number;
  export const G1_PRICE_HIGH: number;
  export const G2_MAX_PER_DEX: number;

  export function readNumber(value: unknown): number | null;
  export function readString(value: unknown): string | null;
  export function readList(response: unknown): readonly Record<string, unknown>[];

  export function selectReferencePool(
    pools: readonly unknown[],
  ): { address: string; name: string | null; reserveUsd: number; basePriceUsd: number } | null;

  export type Candle = {
    readonly timestamp: number;
    readonly open: number;
    readonly high: number;
    readonly low: number;
    readonly close: number;
    readonly volume: number;
  };

  export function selectCompleteCandle(rows: unknown): Candle | null;
  export function readWindowVolume(detail: unknown): number | null;
  export function readBasePrice(detail: unknown): number | null;
  export function readReserve(detail: unknown): number | null;
  export function hasFeePercentage(detail: unknown): boolean;

  export function selectFeeSample(
    pools: readonly unknown[],
    wanted: number,
  ): { address: string; dex: string; name: string | null }[];

  export function describeDepth(rows: readonly unknown[]): {
    candles: number;
    oldest: string | null;
    newest: string | null;
  };

  export function solanaMints(issuer: unknown): string[];
  export function poolsFromTokenMulti(
    response: unknown,
  ): { address: string; reserveUsd: number | null }[];
  export function chunk<T>(items: readonly T[], size: number): T[][];
  export function describeTrades(trades: readonly unknown[]): {
    usable: number;
    total: number;
    anomalous: number;
  };
}

declare module "*/memo-reader.mjs" {
  export const MEMO_PROGRAM_ID: string;

  export type ChainMemo =
    | { readonly kind: "memo"; readonly memoText: string; readonly ref: { readonly resultId: string; readonly resultHash: string }; readonly blockTime: number | null; readonly slot: number | null }
    | { readonly kind: "malformed-memo"; readonly memoText: string }
    | { readonly kind: "not-ours"; readonly memos: readonly string[] }
    | { readonly kind: "no-transaction" }
    | { readonly kind: "unreachable"; readonly reason: string };

  export function readChainMemo(options: {
    readonly rpcUrl: string;
    readonly signature: string;
    readonly memoPrefix: string;
    readonly parseMemoText: (
      text: string,
      prefix: string,
    ) => { readonly resultId: string; readonly resultHash: string } | null;
    readonly fetchImpl?: typeof fetch;
    readonly timeoutMs?: number;
  }): Promise<ChainMemo>;
}

declare module "*/verify-report.mjs" {
  export function compareReceipt(input: {
    readonly receipt: Record<string, unknown> & { readonly createdAt: string };
    readonly config: { readonly version: string };
    readonly actualSnapshotHash: string;
    readonly snapshotOk: boolean;
    readonly computedHash: string;
  }): string[];

  export function compareChain(input: {
    readonly receipt: Record<string, unknown> & { readonly createdAt: string };
    readonly chain: unknown;
  }): string[];

  export function renderReport(input: {
    readonly receipt: Record<string, unknown>;
    readonly config: { readonly version: string };
    readonly actualSnapshotHash: string;
    readonly computedHash: string;
    readonly findings: readonly string[];
    readonly online?: boolean;
  }): string[];

  export function renderChain(chain: unknown, findings: readonly string[]): string[];
}
