/**
 * Reading the committed registry and its artifacts off disk.
 *
 * ## Why this is an adapter and not part of `classify`
 *
 * `core/registry/classify.ts` is pure: it takes a parsed registry, a parsed
 * artifact store and a hasher. `core/` may not import `node:fs`, and that
 * restriction is load-bearing rather than stylistic — the same classifier has to
 * run in the browser and in the offline verifier.
 *
 * So the filesystem lives here, at the edge, and its job is narrow: read the two
 * files, hand them over as plain values, and turn a missing directory into an
 * empty store rather than an exception.
 *
 * ## Why a missing registry is not an error
 *
 * `data/registry/` does not exist in this repository, and Phase 3.12 §10.5 (P-1)
 * says so. A loader that threw would force every caller to catch, and a caller
 * that catches broadly reads the throw as "no answer". Returning `null` means
 * `classify` receives `registry: null` and refuses with R01 — a value, with a rule
 * id, that a screen can render.
 *
 * ## What this does not claim
 *
 * That the registry is authentic. It reads bytes from this repository. Whether
 * those bytes are a correct description of the chain is the H1 residual
 * (Phase 3.12 §4.7), and no loader can close it.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { DIRECTORY_MARKER } from "../../core/registry/artifact-reader.js";

/** Where the registry and its artifacts live, relative to the data directory. */
const REGISTRY_DIR = "registry";
const EVIDENCE_DIR = "evidence";
const REGISTRY_FILE = "registry.json";

export type RegistrySource = {
  /** The parsed registry, or `null` when no registry is committed. */
  readonly registry: unknown;
  /** Artifact path -> file text, or `DIRECTORY_MARKER` for a non-file. */
  readonly artifacts: Readonly<Record<string, unknown>>;
};

/**
 * Reads the registry and every artifact beside it.
 *
 * Never throws: a registry file that is not JSON becomes `null` (which R01
 * refuses), and a missing evidence directory becomes an empty store (which R13
 * refuses per artifact). Both are refusals the classifier names, rather than a
 * crash the caller has to interpret.
 */
export function readRegistrySource(dataDir: string): RegistrySource {
  return {
    registry: readRegistry(join(dataDir, REGISTRY_DIR, REGISTRY_FILE)),
    artifacts: readArtifacts(join(dataDir, EVIDENCE_DIR)),
  };
}

function readRegistry(path: string): unknown {
  if (!isFile(path)) return null;

  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}

/**
 * Every entry in `data/evidence/`, keyed by file name.
 *
 * The key is the bare file name, which is what `evidence.artifactPath` holds — a
 * path relative to the evidence directory, so a registry cannot point outside it.
 * A subdirectory is recorded as `DIRECTORY_MARKER` rather than skipped, because
 * "the registry names a directory" is a fact the classifier should refuse by name
 * (R13, `is-a-directory`) instead of reporting as a missing file.
 */
function readArtifacts(dir: string): Readonly<Record<string, unknown>> {
  if (!existsSync(dir)) return {};

  const store: Record<string, unknown> = {};
  for (const name of readdirSync(dir)) {
    store[name] = readEntry(join(dir, name));
  }

  return store;
}

function readEntry(path: string): unknown {
  try {
    if (!statSync(path).isFile()) return DIRECTORY_MARKER;

    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
