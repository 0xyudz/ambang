import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { readRegistrySource } from "../../../adapters/storage/registry-reader.js";
import { DIRECTORY_MARKER } from "../../../core/registry/artifact-reader.js";

/**
 * Reading the registry off disk, without ever throwing.
 *
 * ## Why a missing registry is `null` rather than an error
 *
 * `data/registry/` does not exist in this repository, and Phase 3.12 §10.5 (P-1)
 * says so. A loader that threw would force every caller to catch, and a caller that
 * catches broadly reads the throw as "no answer". Returning `null` means `classify`
 * receives `registry: null` and refuses with R01 — a value, with a rule id, that a
 * screen can render.
 *
 * ## Why a directory is recorded rather than skipped
 *
 * "The registry names a directory" is a fact about the repository, and R13 has a
 * reason for it (`is-a-directory`). Skipping the entry would turn it into a missing
 * file, which sends a reader looking for a deleted artifact instead of a misplaced
 * folder.
 *
 * ## What this does not claim
 *
 * That the registry is authentic. It reads bytes from this repository. Whether those
 * bytes correctly describe the chain is the H1 residual (Phase 3.12 §4.7), and no
 * loader can close it.
 */
let dataDir: string;

beforeEach(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), "ambang-registry-"));
});

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

function writeRegistry(text: string): void {
  mkdirSync(path.join(dataDir, "registry"), { recursive: true });
  writeFileSync(path.join(dataDir, "registry", "registry.json"), text, "utf8");
}

function writeArtifact(name: string, text: string): void {
  mkdirSync(path.join(dataDir, "evidence"), { recursive: true });
  writeFileSync(path.join(dataDir, "evidence", name), text, "utf8");
}

describe("readRegistrySource with no data directory", () => {
  it("returns a null registry and an empty artifact store", () => {
    const source = readRegistrySource(path.join(dataDir, "absent"));

    expect(source.registry).toBeNull();
    expect(source.artifacts).toEqual({});
  });

  it("returns a null registry when the registry directory exists but the file does not", () => {
    mkdirSync(path.join(dataDir, "registry"), { recursive: true });

    expect(readRegistrySource(dataDir).registry).toBeNull();
  });
});

describe("readRegistrySource reading the registry", () => {
  it("parses a registry file", () => {
    writeRegistry(JSON.stringify({ network: "solana", registryVersion: "0.1.0" }));

    expect(readRegistrySource(dataDir).registry).toEqual({ network: "solana", registryVersion: "0.1.0" });
  });

  it("returns null for a file that is not JSON, rather than throwing", () => {
    writeRegistry("{not json");

    expect(readRegistrySource(dataDir).registry).toBeNull();
  });

  it("returns null for a zero-byte registry file", () => {
    writeRegistry("");

    expect(readRegistrySource(dataDir).registry).toBeNull();
  });

  it("returns the parsed value even when it is an array, leaving R01 to refuse it", () => {
    // The loader's job is to read, not to judge. `classify` names the rule; a loader
    // that refused here would report a parse failure for a file that parsed fine.
    writeRegistry("[]");

    expect(readRegistrySource(dataDir).registry).toEqual([]);
  });
});

describe("readRegistrySource reading the artifact store", () => {
  it("keys artifacts by bare file name", () => {
    writeArtifact("ev-pool.json", '{"schema":"evidence/v1"}');

    const source = readRegistrySource(dataDir);

    expect(Object.keys(source.artifacts)).toEqual(["ev-pool.json"]);
    expect(source.artifacts["ev-pool.json"]).toBe('{"schema":"evidence/v1"}');
  });

  it("returns file text rather than parsed values, leaving parsing to the reader", () => {
    // `readArtifact` in `core/` does the parsing so that the app, the offline
    // verifier and a test all parse identically. A loader that pre-parsed would give
    // those three call sites different error surfaces.
    writeArtifact("ev-pool.json", "not json at all");

    expect(readRegistrySource(dataDir).artifacts["ev-pool.json"]).toBe("not json at all");
  });

  it("records a directory as the directory marker", () => {
    mkdirSync(path.join(dataDir, "evidence", "nested"), { recursive: true });

    const source = readRegistrySource(dataDir);

    expect(source.artifacts.nested).toBe(DIRECTORY_MARKER);
  });

  it("returns an empty store when the evidence directory is absent", () => {
    writeRegistry("{}");

    expect(readRegistrySource(dataDir).artifacts).toEqual({});
  });

  it("reads several artifacts at once", () => {
    writeArtifact("a.json", "{}");
    writeArtifact("b.json", "{}");

    expect(Object.keys(readRegistrySource(dataDir).artifacts).sort()).toEqual(["a.json", "b.json"]);
  });
});

describe("readRegistrySource against this repository", () => {
  it("finds no committed registry, which is the documented state (P-1)", () => {
    // The product's honest current answer: no registry, so every pool is unresolved.
    // This asserts the repository state rather than a fixture, so it would fail loudly
    // if someone added a registry without the evidence to back it.
    const source = readRegistrySource(path.resolve(process.cwd(), "data"));

    expect(source.registry).toBeNull();
    expect(source.artifacts).toEqual({});
  });
});
