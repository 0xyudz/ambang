/**
 * Reading the committed registry and its artifacts in a browser.
 *
 * ## Why this is not `adapters/storage/registry-reader.ts`
 *
 * That module is correct and it imports `node:fs`, so it cannot run in the bundle.
 * The classifier itself must run in three places — the app, the offline verifier and a
 * test — and `core/` is forbidden from touching a filesystem for exactly that reason.
 * This is the browser's counterpart: same two values out, no directory listing.
 *
 * ## Why no directory listing is needed
 *
 * The evidence directory cannot be enumerated over HTTP, and it does not need to be.
 * Each artifact path is **named by the registry itself** (`evidence[id].artifactPath`),
 * so the loader reads the registry first and then fetches exactly the files it names.
 * A path the registry does not name is a path nothing can read, which is the correct
 * shape: the registry is the index, and a loader that discovered files the registry
 * never mentioned would be trusting bytes nothing vouched for.
 *
 * ## Why a missing registry is a value and not an error
 *
 * `data/registry/` does not exist in this repository (Phase 3.12 §10.5, P-1). A loader
 * that threw would force every caller to catch, and a caller that catches broadly reads
 * the throw as "no answer". Returning `null` means `classify` receives
 * `registry: null` and refuses with R01 — a rule id a screen can render.
 *
 * ## What this does not claim
 *
 * That the registry is authentic. It reads bytes from this deployment. Whether those
 * bytes describe the chain is the H1 residual (Phase 3.12 §4.7), and no loader closes
 * it.
 */
import { DIRECTORY_MARKER } from "../../../core/registry/artifact-reader.js";
import type { GateEvidence } from "../../../application/gate-run.js";

/** Where the registry and its artifacts are served from, relative to the site root. */
const REGISTRY_URL = "/data/registry/registry.json";
const EVIDENCE_BASE = "/data/evidence/";

/**
 * The registry and the artifacts it names.
 *
 * Never throws. A registry that is absent, unreadable or not JSON becomes `null`, which
 * R01 refuses; an artifact that cannot be fetched is simply not in the store, which R13
 * refuses as `missing`. Both are refusals the classifier names, not crashes the caller
 * has to interpret.
 */
export async function loadEvidence(fetcher: typeof fetch = fetch): Promise<GateEvidence> {
  const registry = await readRegistry(fetcher);
  if (registry === null) return { registry: null, artifacts: {} };

  return { registry, artifacts: await readArtifacts(registry, fetcher) };
}

/**
 * The parsed registry, or `null` for every reason it could not be one.
 *
 * A 404 is the ordinary case in this repository, not a failure: it means no registry is
 * committed. Any other status, a body that is not JSON, and a body that parses to a
 * scalar all become `null` as well, because R01's job is to say "this is not a
 * registry" and it can only do that if it is handed the value.
 */
async function readRegistry(fetcher: typeof fetch): Promise<unknown> {
  try {
    const response = await fetcher(REGISTRY_URL, { headers: { accept: "application/json" } });
    if (!response.ok) return null;

    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

/**
 * Every artifact the registry names, keyed by its own `artifactPath`.
 *
 * The key is the bare path as recorded, because that is what `readArtifact` looks up.
 * A subdirectory is not representable over HTTP and is not attempted: a path ending in
 * `/` is recorded as `DIRECTORY_MARKER` so the classifier refuses it by name
 * (`is-a-directory`, R13) instead of reporting a missing file — the same distinction the
 * filesystem reader preserves.
 */
async function readArtifacts(
  registry: unknown,
  fetcher: typeof fetch,
): Promise<Readonly<Record<string, unknown>>> {
  const paths = artifactPathsOf(registry);
  const store: Record<string, unknown> = {};

  for (const path of paths) {
    // A path ending in `/` is a directory in the committed layout, which HTTP cannot
    // serve. Recording the marker keeps the classifier's `is-a-directory` refusal
    // reachable in the browser instead of turning it into "missing".
    if (path.endsWith("/")) {
      store[path] = DIRECTORY_MARKER;
      continue;
    }

    const text = await readArtifactText(path, fetcher);
    // Absent from the store rather than set to `""`: `readArtifact` reports a missing
    // key as `missing` and an empty string as `empty-file`, and those are different
    // facts about the deployment. A fetch that failed tells us nothing about the file.
    if (text !== null) store[path] = text;
  }

  return store;
}

/**
 * The distinct artifact paths the registry's evidence section names.
 *
 * Read defensively: the registry is untrusted JSON at this point, so a missing
 * `evidence` section, a non-record entry or a non-string `artifactPath` contributes
 * nothing rather than throwing. R01 and R08 refuse those shapes later, with rule ids.
 */
function artifactPathsOf(registry: unknown): readonly string[] {
  const evidence = evidenceSectionOf(registry);
  if (evidence === null) return [];

  const paths = new Set<string>();
  for (const record of Object.values(evidence)) {
    const path = artifactPathOf(record);
    if (path !== null) paths.add(path);
  }

  return [...paths];
}

/** The registry's `evidence` section, or `null` when the shape does not have one. */
function evidenceSectionOf(registry: unknown): Readonly<Record<string, unknown>> | null {
  if (typeof registry !== "object" || registry === null) return null;

  const evidence = (registry as Readonly<Record<string, unknown>>).evidence;
  if (typeof evidence !== "object" || evidence === null) return null;

  return evidence as Readonly<Record<string, unknown>>;
}

/** One evidence record's `artifactPath`, or `null` when it does not name a usable one. */
function artifactPathOf(record: unknown): string | null {
  if (typeof record !== "object" || record === null) return null;

  const path = (record as Readonly<Record<string, unknown>>).artifactPath;

  return typeof path === "string" && path.length > 0 ? path : null;
}

/**
 * One artifact as text, or `null` when it could not be read at all.
 *
 * `null` rather than `""` on a failed fetch: an empty string is the store's own word
 * for "this file exists and has no bytes" (`empty-file`, R13), and claiming that about
 * a 404 would be a false statement about the deployment. A file that really is empty
 * comes back as `""` and keeps its own refusal.
 */
async function readArtifactText(path: string, fetcher: typeof fetch): Promise<string | null> {
  try {
    const response = await fetcher(`${EVIDENCE_BASE}${path}`, { headers: { accept: "application/json" } });
    if (!response.ok) return null;

    return await response.text();
  } catch {
    return null;
  }
}
