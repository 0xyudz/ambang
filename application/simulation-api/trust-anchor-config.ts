/**
 * Resolving the deployment's registry trust anchor from environment configuration.
 *
 * ## Why the keys are parsed here rather than in `trust-anchor.ts`
 *
 * `core/registry/trust-anchor.ts` answers "does this signature verify against these keys". It
 * must not also decide how a deployment spells a key, because that is a fact about a process
 * and not about the contract — and `core/` may not read the environment at all.
 *
 * So the parsing lives here, at the boundary, and it is **strict**: a malformed key list is a
 * configuration refusal, not an empty trust set. Those two would behave identically at the
 * gate (both refuse) but differently for an operator: an empty set is "you provisioned
 * nothing", while a malformed list is "what you provisioned is wrong". Reporting them alike
 * would send someone to add a key they had already added.
 *
 * ## Why the manifest path is a separate input
 *
 * A manifest stored beside the registry it protects is protected by exactly nothing: the
 * attacker who rewrites the registry can rewrite the manifest in the same edit. So the path is
 * supplied by the deployment and the file is read from wherever the operator put it. This
 * module does not check that it is outside `data/` — it cannot know the deployment's layout —
 * but the recommendation is stated in `docs/PHASE_10_9_7_TRUST_ENFORCEMENT.md` and the
 * limitation is in the report rather than implied away.
 */
import { readFileSync } from "node:fs";

import { verifyEd25519 } from "../../adapters/crypto/ed25519.js";
import { revocationListOf, revocationProblems } from "../../core/registry/key-revocation.js";
import type { Revocation } from "../../core/registry/key-revocation.js";
import type { TrustedKey } from "../../core/registry/trust-anchor.js";
import type { TrustConfig } from "../verify-registry-trust.js";

/** A resolved anchor, or the sentence explaining why it could not be resolved. */
export type TrustConfigOutcome =
  | { readonly ok: true; readonly trust: TrustConfig }
  | { readonly ok: false; readonly reason: string };

/**
 * The environment variable this module parses.
 *
 * Named once so every refusal sentence spells it identically. An operator who reads three
 * different spellings of the same variable in three refusals has to guess which is real.
 */
const ENV_KEYS = "AMBANG_TRUSTED_REGISTRY_KEYS";

/**
 * Builds the trust configuration, or refuses with a sentence naming the variable to fix.
 *
 * `manifest: null` with an empty key list is the honest state of a deployment that has
 * provisioned nothing: `verifyRegistryTrust` then refuses at R49 with `trust-anchor-empty`,
 * which is a refusal an operator can act on. A *malformed* key list is different and returns
 * `ok: false` here, so the route answers 503 at startup instead of at the first request.
 */
export function resolveTrustConfig(input: {
  readonly trustedRegistryKeys: unknown;
  readonly registryManifestPath: unknown;
  readonly revocationListPath: unknown;
}): TrustConfigOutcome {
  const keys = parseKeys(input.trustedRegistryKeys);
  if (!keys.ok) return keys;

  const manifest = readManifest(input.registryManifestPath);
  if (!manifest.ok) return manifest;

  const revocations = readRevocations(input.revocationListPath);
  if (!revocations.ok) return revocations;

  return {
    ok: true,
    trust: {
      manifest: manifest.manifest,
      trustedKeys: keys.keys,
      revocations: revocations.revocations,
      verifySignature: verifyEd25519,
    },
  };
}

/**
 * Parses `AMBANG_TRUSTED_REGISTRY_KEYS` as a JSON array of `{ keyId, publicKeyHex }`.
 *
 * Absence is an empty list, not a refusal: a deployment that has not provisioned a key is a
 * real state (this repository is in it), and the gate refuses it by name. A *present* value
 * that is not this shape is a mistake worth a 503, because a typo in a key would otherwise
 * look like an attack at the gate.
 */
function parseKeys(raw: unknown): { readonly ok: true; readonly keys: readonly TrustedKey[] } | { readonly ok: false; readonly reason: string } {
  const list = keyListOf(raw);
  if (!list.ok) return list;

  const keys: TrustedKey[] = [];
  for (const entry of list.entries) {
    const key = keyOf(entry);
    if (key === null) return { ok: false, reason: malformedKeyReason() };
    keys.push(key);
  }

  return { ok: true, keys };
}

/**
 * The parsed array, or the refusal explaining why there is none.
 *
 * Split from `parseKeys` so the "absent", "not a string", "not JSON" and "not an array" cases
 * are one function with one exit each, rather than four branches interleaved with the loop.
 */
function keyListOf(
  raw: unknown,
): { readonly ok: true; readonly entries: readonly unknown[] } | { readonly ok: false; readonly reason: string } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, entries: [] };
  if (typeof raw !== "string") return { ok: false, reason: `${ENV_KEYS} must be a JSON string.` };

  const parsed = parsedJson(raw);
  if (parsed === INVALID) return { ok: false, reason: `${ENV_KEYS} is not valid JSON.` };
  if (!Array.isArray(parsed)) return { ok: false, reason: `${ENV_KEYS} must be a JSON array.` };

  return { ok: true, entries: parsed };
}

function parsedJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return INVALID;
  }
}

/** A sentinel `JSON.parse` cannot return, so "unparsable" and "parsed to undefined" differ. */
const INVALID = Symbol("invalid-json");

function malformedKeyReason(): string {
  return (
    `${ENV_KEYS} entries must be objects with string keyId and 64-hex ` +
    'publicKeyHex, e.g. [{"keyId":"ops-2026-01","publicKeyHex":"ab..."}].'
  );
}

/** One key, or `null` when the entry is not that shape. */
function keyOf(entry: unknown): TrustedKey | null {
  if (typeof entry !== "object" || entry === null) return null;

  const { keyId, publicKeyHex } = entry as Record<string, unknown>;
  if (typeof keyId !== "string" || keyId === "") return null;
  if (typeof publicKeyHex !== "string" || !/^[0-9a-f]{64}$/.test(publicKeyHex)) return null;

  return { keyId, publicKeyHex };
}

/**
 * Reads the signed manifest, or reports the absence as a value.
 *
 * A missing path or an unreadable file is `manifest: null`, which the gate refuses at R49. A
 * file that exists but is not JSON is also `manifest: null`: from the contract's point of view
 * both are "no usable manifest", and the refusal names the anchor rather than a parse error.
 */
function readManifest(
  rawPath: unknown,
): { readonly ok: true; readonly manifest: unknown } | { readonly ok: false; readonly reason: string } {
  if (rawPath === undefined || rawPath === null || rawPath === "") return { ok: true, manifest: null };
  if (typeof rawPath !== "string") {
    return { ok: false, reason: "AMBANG_REGISTRY_MANIFEST_PATH must be a file path." };
  }

  try {
    return { ok: true, manifest: JSON.parse(readFileSync(rawPath, "utf8")) };
  } catch {
    // Not a startup failure: the file may be provisioned after the process starts, and the
    // gate's refusal names the anchor. An operator reading R49 sees what to provision.
    return { ok: true, manifest: null };
  }
}

/**
 * Reads the revocation list, or reports its absence as an empty list.
 *
 * ## Why absence is an empty list and malformation is a refusal
 *
 * The two are different deployment states with different remedies. A deployment that has never
 * provisioned a revocation list has withdrawn no keys, and refusing every run for that would
 * make an optional control mandatory — which is how a security control gets commented out. A
 * file that exists but is not a revocation list is a *mistake*: the operator believes they have
 * withdrawn a key and has not, and that belief is the dangerous part. So the file's content is
 * validated by `revocationListOf` and a malformed one stops startup.
 *
 * ## Why a missing file at a configured path is a refusal, not an empty list
 *
 * If `AMBANG_REGISTRY_REVOCATIONS_PATH` is set, the operator is asserting there is a list. A
 * path that does not resolve is then a broken deployment, not an unconfigured one, and treating
 * it as "nothing revoked" would silently discard every withdrawal the operator meant to make.
 */
function readRevocations(
  rawPath: unknown,
): { readonly ok: true; readonly revocations: readonly Revocation[] } | { readonly ok: false; readonly reason: string } {
  if (rawPath === undefined || rawPath === null || rawPath === "") return { ok: true, revocations: [] };
  if (typeof rawPath !== "string") {
    return { ok: false, reason: "AMBANG_REGISTRY_REVOCATIONS_PATH must be a file path." };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(rawPath, "utf8"));
  } catch {
    return {
      ok: false,
      reason: `AMBANG_REGISTRY_REVOCATIONS_PATH (${rawPath}) is set but could not be read as JSON.`,
    };
  }

  const parsed = revocationListOf(raw);
  if (!parsed.ok) {
    return { ok: false, reason: `AMBANG_REGISTRY_REVOCATIONS_PATH is not a revocation list: ${parsed.reason}.` };
  }

  // Coherence problems are reported at startup rather than at the gate: a duplicate or a
  // dangling `supersedes` is an operator mistake that would otherwise surface as a confusing
  // refusal on some later run.
  const problems = revocationProblems(parsed.revocations);
  if (problems.length > 0) {
    return { ok: false, reason: `AMBANG_REGISTRY_REVOCATIONS_PATH is incoherent: ${problems.join("; ")}.` };
  }

  return { ok: true, revocations: parsed.revocations };
}
