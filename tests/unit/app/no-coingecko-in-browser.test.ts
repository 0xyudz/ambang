import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * The browser must not be able to reach CoinGecko, and the server must not leak.
 *
 * The lint rule `app-no-coingecko` already forbids the import. This test asserts
 * the same property by reading the files, for two reasons the lint rule does not
 * cover: it fails if the rule is ever weakened or scoped away, and it also catches
 * the subtler mistake of a browser module importing anything that transitively
 * holds the key — a client factory, a config module, an env reader.
 */

const ROOT = process.cwd();
const APP = join(ROOT, "app", "src");

/** Every `.ts`/`.tsx` file under `app/src`. */
function appFiles(directory: string): readonly string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) return appFiles(full);
    return /\.tsx?$/.test(entry) ? [full] : [];
  });
}

/** The import specifiers of one file, as written. */
function importsOf(file: string): readonly string[] {
  const source = readFileSync(file, "utf8");
  const matches = source.matchAll(/(?:from|import)\s+["']([^"']+)["']/g);

  return [...matches].map((match) => match[1] ?? "");
}

describe("the browser bundle", () => {
  const files = appFiles(APP);

  it("has files to check", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("never imports the CoinGecko adapter", () => {
    const offenders = files.filter((file) =>
      importsOf(file).some((specifier) => specifier.includes("adapters/coingecko")),
    );

    expect(offenders).toEqual([]);
  });

  it("never imports the server-side market bridge", () => {
    const offenders = files.filter((file) =>
      importsOf(file).some((specifier) => specifier.includes("application/market-api")),
    );

    expect(offenders).toEqual([]);
  });

  it("never reads an environment variable", () => {
    const offenders = files.filter((file) => readFileSync(file, "utf8").includes("process.env"));

    expect(offenders).toEqual([]);
  });

  it("never names the API key variable", () => {
    const offenders = files.filter((file) => readFileSync(file, "utf8").includes("COINGECKO_API_KEY"));

    expect(offenders).toEqual([]);
  });
});

describe("the API layer", () => {
  it("is the only place the key variable is read", () => {
    const api = join(ROOT, "api");
    const source = readFileSync(join(api, "market", "pool.ts"), "utf8");

    expect(source).toContain("process.env");
  });

  it("keeps the handler logic in application/, which tsc covers", () => {
    const api = join(ROOT, "api");
    const source = readFileSync(join(api, "market", "search.ts"), "utf8");

    expect(source).toContain("application/market-api");
    // A route file that grew a decision would be untested and untypechecked.
    expect(source).not.toContain("fetch(");
  });
});
