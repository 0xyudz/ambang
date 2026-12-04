/**
 * Reading and writing `data/tokens.json`, the recorded token-logo file.
 *
 * ## Why merging, not replacing
 *
 * The file accumulates: recording one pool adds the tokens of that pool and leaves
 * every other token alone. A replace would make the file's contents depend on which
 * pool was recorded last, so a reader could lose a logo for a pool they did not touch.
 *
 * ## Why the write is atomic
 *
 * A crash mid-write would otherwise leave a truncated JSON file, and every card would
 * then fail to load any logo — a display-only file taking down a screen that has
 * nothing to do with it. Writing to a temporary path and renaming makes the swap
 * all-or-nothing.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { PoolPair, TokenLogo, TokenLogoFile } from "../../core/types/token-logo.js";

export function tokenLogoPath(dataDir: string): string {
  return path.join(dataDir, "tokens.json");
}

export type TokenLogoRecord = {
  readonly tokens: readonly TokenLogo[];
  readonly pools: readonly PoolPair[];
};

/** Reads the recorded logos. A missing file is an empty record, not an error. */
export function readTokenLogos(dataDir: string): TokenLogoRecord {
  const file = tokenLogoPath(dataDir);
  if (!existsSync(file)) return { tokens: [], pools: [] };

  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  const record = parsed as TokenLogoFile;
  if (typeof parsed !== "object" || parsed === null || !Array.isArray(record.tokens)) {
    throw new Error(`readTokenLogos: ${file} has no tokens array.`);
  }

  return { tokens: record.tokens, pools: Array.isArray(record.pools) ? record.pools : [] };
}

export type MergeTokenLogosOptions = {
  readonly network: string;
  readonly fetchedAt: string;
};

/**
 * Merges one pool's logos and pair into the file and returns its path.
 *
 * A token already recorded keeps its **newer** artwork: the incoming entry wins,
 * because a re-record is a deliberate refresh and the whole point of running the
 * script again is to pick up a changed image. Sorted by mint and by pool so two runs
 * that record the same pools produce byte-identical files.
 */
export function mergeTokenLogos(
  dataDir: string,
  incoming: TokenLogoRecord,
  options: MergeTokenLogosOptions,
): string {
  const file = tokenLogoPath(dataDir);
  const existing = readTokenLogos(dataDir);

  const byMint = new Map<string, TokenLogo>();
  for (const logo of existing.tokens) byMint.set(logo.mint, logo);
  for (const logo of incoming.tokens) byMint.set(logo.mint, logo);

  const byPool = new Map<string, PoolPair>();
  for (const pair of existing.pools) byPool.set(pair.pool, pair);
  for (const pair of incoming.pools) byPool.set(pair.pool, pair);

  const body: TokenLogoFile = {
    schemaVersion: 1,
    network: options.network,
    fetchedAt: options.fetchedAt,
    tokens: [...byMint.values()].sort((left, right) => left.mint.localeCompare(right.mint)),
    pools: [...byPool.values()].sort((left, right) => left.pool.localeCompare(right.pool)),
  };

  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(body, null, 2)}\n`, "utf8");
  renameSync(temporary, file);
  return file;
}
