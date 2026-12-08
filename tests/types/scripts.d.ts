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

declare module "*/source-scan.mjs" {
  /** Where the engine and the receipt builder are defined. */
  export const ENGINE_MODULE: string;
  export const ISSUANCE_MODULE: string;
  export const ENGINE_EXPORT: string;
  export const ISSUANCE_EXPORT: string;

  /** Gate call names, by the module that defines them. */
  export const GATE_SOURCES: Record<string, readonly string[]>;
  export const GATE_PRODUCERS: readonly string[];
  export const GATE_CHECKS: readonly string[];

  export type CallSite = { readonly name: string; readonly line: number };
  export type Reexport = { readonly name: string; readonly line: number };

  export type Facts = {
    readonly from: string;
    readonly id: string;
    readonly imports: readonly { readonly local: string; readonly imported: string; readonly from: string }[];
    readonly reexports: readonly {
      readonly exported: string;
      readonly from: string | null;
      readonly imported: string;
      readonly local: string;
    }[];
    readonly wildcardReexports: readonly string[];
    readonly dynamicImports: readonly { readonly specifier: string; readonly from: string | null }[];
    readonly localExports: ReadonlySet<string>;
    readonly calls: readonly {
      readonly name: string;
      readonly member: boolean;
      readonly object: string | null;
      readonly line: number;
      readonly assignedTo: string | null;
      readonly used: boolean;
    }[];
    readonly assignments: readonly { readonly local: string; readonly target: string }[];
    readonly references: ReadonlyMap<string, number>;
  };

  export type GateEvidence = {
    readonly checks: readonly CallSite[];
    readonly discarded: readonly CallSite[];
  };

  export function resolveSpecifier(fromFile: string, specifier: string): string | null;
  export function moduleId(file: string): string;
  export function moduleFacts(source: string, fromFile: string): Facts;
  export function exportNamesOf(
    factsList: readonly Facts[],
    rootModule: string,
    rootExport: string,
  ): ReadonlyMap<string, ReadonlySet<string>>;
  export function exportersOf(
    factsList: readonly Facts[],
    rootExport: string,
    rootModule: string,
  ): ReadonlySet<string>;
  export function localsOf(
    facts: Facts,
    names: ReadonlyMap<string, ReadonlySet<string>>,
  ): { readonly locals: ReadonlyMap<string, string>; readonly namespaces: ReadonlySet<string> };
  export function engineCallSites(
    facts: Facts,
    names: ReadonlyMap<string, ReadonlySet<string>>,
  ): readonly CallSite[];
  export function issuanceCallSites(
    facts: Facts,
    names: ReadonlyMap<string, ReadonlySet<string>>,
  ): readonly CallSite[];
  export function reexportsOf(
    facts: Facts,
    names: ReadonlyMap<string, ReadonlySet<string>>,
  ): readonly Reexport[];
  export function gateEvidence(facts: Facts, allFacts?: readonly Facts[]): GateEvidence;
}

declare module "*/no-bypass-rules.mjs" {
  import type { CallSite, Reexport } from "*/source-scan.mjs";

  export const UNGATED_ALLOWLIST: readonly { readonly file: string; readonly why: string }[];
  export const ISSUANCE_SITES: readonly string[];

  export type EngineCaller = {
    readonly file: string;
    readonly calls: readonly CallSite[];
    readonly checks: readonly CallSite[];
    readonly discarded: readonly CallSite[];
    readonly gated: boolean;
  };

  export type IssuanceSite = {
    readonly file: string;
    readonly calls: readonly CallSite[];
    readonly checks: readonly CallSite[];
    readonly gated: boolean;
  };

  export type Scan = {
    readonly files: readonly string[];
    readonly engineCallers: readonly EngineCaller[];
    readonly issuanceSites: readonly IssuanceSite[];
    readonly builderReexports: readonly { readonly file: string; readonly names: readonly Reexport[] }[];
  };

  export function scanTree(
    inputs: readonly { readonly file: string; readonly source: string }[],
  ): Scan;
  export function violationsOf(scan: Scan): string[];
  export function staleAllowlistEntries(scan: Scan): string[];
  export const GATE_PRODUCER_NAMES: readonly string[];
}

declare module "*/legacy-pin-policy.mjs" {
  export type PinEntry = { readonly resultId: string; readonly pin: string };

  export const FROZEN_PINS: readonly PinEntry[];
  export const FROZEN_SCHEMA: string;

  export type PinSetProblems = {
    readonly structural: readonly string[];
    readonly removed: readonly string[];
    readonly changed: readonly string[];
    readonly added: readonly string[];
  };

  export function pinSetProblems(pinFile: unknown): PinSetProblems;
  export function pinSetIsFrozen(pinFile: unknown): boolean;
  export function describePinSetProblems(problems: PinSetProblems): string[];
}

declare module "*/verify-report.mjs" {
  /**
   * What `recomputeReceipt` returned, as the report reads it.
   *
   * A discriminated union rather than `{ resultHash: string }`, because a malformed
   * receipt has no hash and the report has to say so instead of printing an empty
   * string beside a real one.
   */
  export type Rebuilt =
    | {
        readonly kind: "recomputed";
        readonly shape: "legacy" | "v2";
        readonly resultHash: string;
      }
    | { readonly kind: "malformed"; readonly problems: readonly string[] };

  /** The P3 verdict for a legacy receipt; `undefined` when the pin rule did not run. */
  export type PinVerdict =
    | { readonly kind: "not-legacy" }
    | { readonly kind: "pinned" }
    | { readonly kind: "unpinned"; readonly reason: string };

  export function compareReceipt(input: {
    readonly receipt: Record<string, unknown> & { readonly createdAt: string };
    readonly config: { readonly version: string };
    readonly actualSnapshotHash: string;
    readonly snapshotOk: boolean;
    readonly rebuilt: Rebuilt;
    readonly pin?: PinVerdict;
  }): string[];

  export function compareChain(input: {
    readonly receipt: Record<string, unknown> & { readonly createdAt: string };
    readonly chain: unknown;
  }): string[];

  export function renderReport(input: {
    readonly receipt: Record<string, unknown>;
    readonly config: { readonly version: string };
    readonly actualSnapshotHash: string;
    readonly rebuilt: Rebuilt;
    readonly shape: "legacy" | "v2";
    readonly findings: readonly string[];
    readonly online?: boolean;
    readonly pin?: PinVerdict;
  }): string[];

  export function renderChain(chain: unknown, findings: readonly string[]): string[];
}
